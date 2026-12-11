import type { Types } from 'mongoose';
import type { AccountLegalDocument, UserRole, UserStatus } from '@app/shared';
import type { LoginInput, RegisterInput } from './auth.schemas.js';
import type { IssuedTokens } from './session/cookies.js';

/** The only shape of a user that ever leaves the server. An allowlist, not a denylist. */
export interface PublicUser {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly emailVerified: boolean;
  readonly twoFactorEnabled: boolean;
  /** Whether the person asked the site to hide the amounts of their money (a display choice kept on the account). */
  readonly hideAmounts: boolean;
  /** The documents this account still has to accept: while any is listed, the product is closed. */
  readonly legalPending: readonly AccountLegalDocument[];
  readonly createdAt: Date;
}

/** Where a request came from, as the security log keeps it (cut to what the log stores by `metaOf`). */
export interface RequestMeta {
  readonly ip: string | undefined;
  readonly userAgent: string | undefined;
}

/** A new account's answer: the person, and the tokens of the sign-in it started with. */
export interface AuthResult {
  readonly user: PublicUser;
  readonly tokens: IssuedTokens;
}

/**
 * How a sign-in ends once the FIRST factor (the password, or Google) is proven: a session, or - for
 * an account with two-factor on - a challenge that only a right code turns into one.
 */
export type SignInOutcome =
  | { readonly kind: 'session'; readonly user: PublicUser; readonly tokens: IssuedTokens }
  | { readonly kind: 'two_factor'; readonly challengeToken: string };

/** Anything that can start a session for an already-authenticated user (e.g. Google sign-in). */
export interface SessionIssuer {
  /**
   * Starts a brand-new session family. The caller has ALREADY verified who this is - ALL of it,
   * the second factor included. A first factor alone goes through `startSignIn`.
   *
   * The 30-day limit counts from now, because a proof was just given. `continuing` is for the one caller that
   * gives no proof - the sign-out of the other devices, which asks for none: its new family carries the moment
   * the sign-in it came from began, or pressing the button would be a way to stay signed in for ever.
   */
  issueSession(
    user: UserLike,
    meta: RequestMeta,
    continuing?: { readonly signedInAt: Date },
  ): Promise<IssuedTokens>;
  /**
   * The first factor is proven. An account with two-factor on gets a challenge and NO session; any
   * other gets its session. Every way of signing in that is not the second factor itself ends here.
   */
  startSignIn(user: UserLike, meta: RequestMeta): Promise<SignInOutcome>;
  /**
   * A person has just signed in - in a browser that may still hold a sign-in, the same account's or another's.
   * Ends the sign-in behind the refresh cookie it presented (all of it), so that it does not stay live in the
   * database as a device nobody holds: in the account's list of devices, and good for a copy of its cookies, for
   * up to 30 days. Called by every route that sets the cookies of a NEW sign-in, after the sign-in succeeded and
   * before its cookies are sent; a failed one ends nothing. Recorded as `auth.session_replaced`. Best effort: a
   * failure to end it is logged and the sign-in goes on (the old one then ends on its own limits).
   */
  endPresentedSignIn(refreshToken: string | undefined, meta: RequestMeta): Promise<void>;
}

/** The sign-in service: registering, signing in with a password, renewing and ending a sign-in. */
export interface AuthService extends SessionIssuer {
  register(input: RegisterInput, meta: RequestMeta): Promise<AuthResult>;
  login(input: LoginInput, meta: RequestMeta): Promise<SignInOutcome>;
  refresh(refreshToken: string | undefined, meta: RequestMeta): Promise<IssuedTokens>;
  logout(refreshToken: string | undefined, meta: RequestMeta): Promise<void>;
}

/** The fields of a user document the sign-in code reads; a document or a plain object with these fits. */
export interface UserLike {
  _id: Types.ObjectId;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  /** Optional: a plain object built by a test or a lean read may not carry it, and an older document has none - it reads as false. */
  hideAmounts?: boolean | undefined;
  sessionVersion: number;
  termsVersion?: string | null | undefined;
  privacyVersion?: string | null | undefined;
  createdAt?: Date;
}
