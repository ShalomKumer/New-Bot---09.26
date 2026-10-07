import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from './authClient.js';
import { GENERIC_ERROR_MESSAGE, NETWORK_ERROR_MESSAGE, describeError } from './messages.js';

describe('describeError', () => {
  it('translates known codes to Hebrew', () => {
    expect(describeError(new ApiError(401, 'INVALID_CREDENTIALS', 'x'))).toBe(
      'האימייל או הסיסמה שגויים',
    );
    expect(describeError(new ApiError(409, 'EMAIL_TAKEN', 'x'))).toBe(
      'כבר קיים חשבון עם האימייל הזה',
    );
    expect(describeError(new ApiError(429, 'VERIFICATION_COOLDOWN', 'x'))).toMatch(/פחות מדקה/);
  });

  it('explains a bot that changed or vanished under the user, instead of a generic failure', () => {
    expect(describeError(new ApiError(409, 'STATUS_CHANGED_CONCURRENTLY', 'x'))).toMatch(
      /השתנה בינתיים/,
    );
    expect(describeError(new ApiError(404, 'NOT_FOUND', 'x'))).toMatch(/נמחק בינתיים/);
  });

  it('says a replacement key must come from the same sub-account, without naming another', () => {
    const message = describeError(new ApiError(422, 'EXCHANGE_ACCOUNT_MISMATCH', 'x'));

    expect(message).toMatch(/אותו תת-חשבון/);
    expect(message).not.toMatch(/תפוס|כבר מחובר/);
  });

  it('explains the guide errors an admin can hit', () => {
    expect(describeError(new ApiError(409, 'GUIDE_VERSION_CONFLICT', 'x'))).toMatch(/מישהו אחר/);
    expect(describeError(new ApiError(415, 'UNSUPPORTED_IMAGE_TYPE', 'x'))).toMatch(/PNG, JPEG/);
    expect(describeError(new ApiError(400, 'GUIDE_IMAGE_UNKNOWN', 'x'))).toMatch(/תמונות|תמונה/);
  });

  it('never shows the server message for an unknown code', () => {
    expect(describeError(new ApiError(500, 'WEIRD_NEW_CODE', 'stack trace here'))).toBe(
      GENERIC_ERROR_MESSAGE,
    );
  });

  it('explains an unreachable server', () => {
    expect(describeError(new NetworkError())).toBe(NETWORK_ERROR_MESSAGE);
  });

  it('falls back for anything else', () => {
    expect(describeError(new Error('boom'))).toBe(GENERIC_ERROR_MESSAGE);
    expect(describeError('string')).toBe(GENERIC_ERROR_MESSAGE);
    expect(describeError(undefined)).toBe(GENERIC_ERROR_MESSAGE);
  });
});
