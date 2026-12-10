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

/** The error code to use when the answer of the API carries none, chosen by the status alone. */
const codeForStatus = (status: number): string => {
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 429) return 'TOO_MANY_REQUESTS';
  return status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST';
};

/** Whether a value has the shape of one validation issue: a path and a message, both text. */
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

/** The JSON body of an answer, or `undefined` when there is none (204) or it is not JSON. */
const parseBody = async (response: Response): Promise<unknown> => {
  if (response.status === 204) return undefined;
  try {
    return await response.json();
  } catch {
    return undefined;
  }
};

/** A file sent as-is (an image upload), not as JSON. */
export interface HttpRawBody {
  readonly data: Blob;
  readonly contentType: string;
}

export interface HttpRequestOptions {
  readonly method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  readonly body?: unknown;
  /** Instead of `body`: the bytes go out untouched, labelled with this content type. */
  readonly rawBody?: HttpRawBody;
  /** Sign-in routes answer 401 on their own terms; a refresh there would be noise. */
  readonly refreshOnUnauthorized?: boolean;
  /** Extra headers of this one request: the proof of a public form's bot check is the only one in use. */
  readonly headers?: Readonly<Record<string, string>> | undefined;
}

/**
 * The fetch/refresh/typed-error layer shared by every API client
 * (`authClient`, `botsClient`, ...). One instance per app: sharing it means a
 * burst of requests across different clients still rotates the refresh token
 * exactly once, instead of racing two independent refreshes against the same
 * cookie.
 */
export interface HttpClient {
  /** Origin of the API. Empty when it is served behind the same host (the dev proxy, too). */
  readonly baseUrl: string;
  request<T>(path: string, options: HttpRequestOptions): Promise<T>;
}

export interface HttpClientOptions {
  readonly baseUrl: string;
  readonly fetchImpl?: typeof fetch;
}

/** Builds the one HTTP layer of the app: every call to the API goes through it, with typed errors and one refresh-and-retry when the session ran out. */
export const createHttpClient = ({
  baseUrl,
  fetchImpl = (...args) => fetch(...args),
}: HttpClientOptions): HttpClient => {
  let refreshInFlight: Promise<boolean> | undefined;

  const send = async (
    path: string,
    { method, body, rawBody, headers }: HttpRequestOptions,
  ): Promise<Response> => {
    try {
      return await fetchImpl(`${baseUrl}${path}`, {
        method,
        credentials: 'include',
        // The browser's HTTP cache is neither read nor written: what the API answers is about whoever is signed in
        // (it says so itself with no-store; this holds even where an answer came without it). Iron rule S9.
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          ...headers,
          ...(rawBody !== undefined
            ? { 'Content-Type': rawBody.contentType }
            : body !== undefined
              ? { 'Content-Type': 'application/json' }
              : {}),
        },
        ...(rawBody !== undefined
          ? { body: rawBody.data }
          : body !== undefined
            ? { body: JSON.stringify(body) }
            : {}),
      });
    } catch {
      throw new NetworkError();
    }
  };

  // Every caller that hits an expired access token shares one refresh, so a
  // burst of requests rotates the refresh token exactly once.
  //
  // Across the tabs of the browser too, where the browser can say so (Web Locks): the refresh token rotates, and
  // two tabs that present the same one at once look like a thief to the API, which ends the whole sign-in. The
  // second tab waits its turn and then presents the cookie the first one received.
  const exclusively = async <T>(task: () => Promise<T>): Promise<T> => {
    if (typeof navigator === 'undefined' || navigator.locks === undefined) return task();
    let began = false;
    try {
      return await navigator.locks.request('auth-refresh', () => {
        began = true;
        return task();
      });
    } catch (error) {
      // The browser refused the lock before the refresh began (a sandboxed origin): refresh without it. An error
      // from the refresh itself is the refresh's own, and is not tried twice.
      if (began) throw error;
      return task();
    }
  };

  const refresh = (): Promise<boolean> => {
    refreshInFlight ??= exclusively(() => send('/api/auth/refresh', { method: 'POST' }))
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshInFlight = undefined;
      });
    return refreshInFlight;
  };

  return {
    baseUrl,
    request: async <T>(path: string, options: HttpRequestOptions): Promise<T> => {
      let response = await send(path, options);

      if (response.status === 401 && options.refreshOnUnauthorized !== false && (await refresh())) {
        response = await send(path, options);
      }

      const payload = await parseBody(response);
      if (!response.ok) throw toApiError(response.status, payload);
      return payload as T;
    },
  };
};
