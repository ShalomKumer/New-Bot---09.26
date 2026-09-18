import type { UserRole, UserStatus } from '@app/shared';

/** The user as the API serialises it: dates arrive as ISO strings. */
export interface User {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly emailVerified: boolean;
  readonly twoFactorEnabled: boolean;
  readonly createdAt: string;
}

export interface RegisterInput {
  readonly email: string;
  readonly password: string;
  readonly displayName: string;
}

export interface LoginInput {
  readonly email: string;
  readonly password: string;
}

export interface ValidationIssue {
  readonly path: string;
  readonly message: string;
}

/** The API answered with an error envelope `{ error: { code, message, details? } }`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: readonly ValidationIssue[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The request never reached the API (offline, DNS, refused connection). */
export class NetworkError extends Error {
  constructor() {
    super('Could not reach the server');
    this.name = 'NetworkError';
  }
}

const codeForStatus = (status: number): string => {
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 429) return 'TOO_MANY_REQUESTS';
  return status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST';
};

const isIssue = (value: unknown): value is ValidationIssue =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { path?: unknown }).path === 'string' &&
  typeof (value as { message?: unknown }).message === 'string';

// The API is ours, but a proxy or load balancer in front of it is not: never
// assume the body of an error response has the shape we expect.
const toApiError = (status: number, payload: unknown): ApiError => {
  const error = (payload as { error?: unknown } | null)?.error;
  if (typeof error !== 'object' || error === null) {
    return new ApiError(status, codeForStatus(status), 'Request failed');
  }
  const { code, message, details } = error as {
    code?: unknown;
    message?: unknown;
    details?: unknown;
  };
  return new ApiError(
    status,
    typeof code === 'string' ? code : codeForStatus(status),
    typeof message === 'string' ? message : 'Request failed',
    Array.isArray(details) ? details.filter(isIssue) : [],
  );
};

const parseBody = async (response: Response): Promise<unknown> => {
  if (response.status === 204) return undefined;
  try {
    return await response.json();
  } catch {
    return undefined;
  }
};

interface RequestOptions {
  readonly method: 'GET' | 'POST';
  readonly body?: unknown;
  /** Sign-in routes answer 401 on their own terms; a refresh there would be noise. */
  readonly refreshOnUnauthorized?: boolean;
}

export interface AuthClient {
  /** Full-page navigation target that starts the Google sign-in handshake. */
  readonly googleSignInUrl: string;
  register(input: RegisterInput): Promise<User>;
  login(input: LoginInput): Promise<User>;
  logout(): Promise<void>;
  me(): Promise<User>;
  verifyEmail(token: string): Promise<User>;
  resendVerification(): Promise<void>;
}

export interface AuthClientOptions {
  /** Origin of the API. Empty when it is served behind the same host (the dev proxy, too). */
  readonly baseUrl: string;
  readonly fetchImpl?: typeof fetch;
}

export const createAuthClient = ({
  baseUrl,
  fetchImpl = (...args) => fetch(...args),
}: AuthClientOptions): AuthClient => {
  let refreshInFlight: Promise<boolean> | undefined;

  const send = async (path: string, { method, body }: RequestOptions): Promise<Response> => {
    try {
      return await fetchImpl(`${baseUrl}${path}`, {
        method,
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new NetworkError();
    }
  };

  // Every caller that hits an expired access token shares one refresh, so a
  // burst of requests rotates the refresh token exactly once.
  const refresh = (): Promise<boolean> => {
    refreshInFlight ??= send('/api/auth/refresh', { method: 'POST' })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshInFlight = undefined;
      });
    return refreshInFlight;
  };

  const request = async <T>(path: string, options: RequestOptions): Promise<T> => {
    let response = await send(path, options);

    if (response.status === 401 && options.refreshOnUnauthorized !== false && (await refresh())) {
      response = await send(path, options);
    }

    const payload = await parseBody(response);
    if (!response.ok) throw toApiError(response.status, payload);
    return payload as T;
  };

  const userOf = (payload: { user: User }): User => payload.user;

  const client: AuthClient = {
    googleSignInUrl: `${baseUrl}/api/auth/google`,

    register: (input) =>
      request<{ user: User }>('/api/auth/register', {
        method: 'POST',
        body: input,
        refreshOnUnauthorized: false,
      }).then(userOf),

    login: (input) =>
      request<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: input,
        refreshOnUnauthorized: false,
      }).then(userOf),

    logout: () =>
      request<void>('/api/auth/logout', { method: 'POST', refreshOnUnauthorized: false }),

    me: () => request<{ user: User }>('/api/auth/me', { method: 'GET' }).then(userOf),

    verifyEmail: (token) =>
      request<{ user: User }>('/api/auth/verify-email', { method: 'POST', body: { token } }).then(
        userOf,
      ),

    resendVerification: () =>
      request<{ ok: true }>('/api/auth/verify-email/send', { method: 'POST', body: {} }).then(
        () => undefined,
      ),
  };

  return client;
};
