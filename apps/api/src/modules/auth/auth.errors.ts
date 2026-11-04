import { AppError } from '../../platform/http/errors.js';

/** A sign-in with an email or password that does not match an account. */
export class InvalidCredentialsError extends AppError {
  constructor() {
    // One message for "no such user" and "wrong password", so the response
    // never confirms whether an email is registered.
    super('Email or password is incorrect', 401, 'INVALID_CREDENTIALS');
  }
}

/** The account is locked for too many wrong passwords (`password/lockout.ts`). */
export class AccountLockedError extends AppError {
  constructor() {
    super('Too many failed attempts. Try again later', 429, 'ACCOUNT_LOCKED');
  }
}

/** The right password for an account the operator suspended. */
export class AccountSuspendedError extends AppError {
  constructor() {
    super('This account is suspended', 403, 'ACCOUNT_SUSPENDED');
  }
}

/** A refresh token that was already rotated is presented again: a replay, so the whole sign-in is ended. */
export class RefreshTokenReusedError extends AppError {
  constructor() {
    super('Session is no longer valid', 401, 'REFRESH_TOKEN_REUSED');
  }
}
