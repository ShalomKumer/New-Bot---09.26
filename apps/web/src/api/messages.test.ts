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

  it('has one sentence for every bad reset link, pointing at a new one', () => {
    expect(describeError(new ApiError(400, 'INVALID_RESET_TOKEN', 'x'))).toMatch(/בקשו קישור חדש/);
  });

  it('has a sentence for the account page’s own refusals', () => {
    expect(describeError(new ApiError(400, 'INCORRECT_PASSWORD', 'x'))).toBe(
      'הסיסמה הנוכחית שגויה',
    );
    expect(describeError(new ApiError(409, 'NO_PASSWORD', 'x'))).toMatch(/Google/);
    expect(describeError(new ApiError(409, 'ACCOUNT_CHANGED', 'x'))).toMatch(/רעננו את הדף/);
  });

  it('says the device in use cannot be ended from the list, and where to go instead', () => {
    expect(describeError(new ApiError(409, 'CURRENT_DEVICE', 'x'))).toMatch(/התנתקו מהאתר/);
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

  it('explains the three ways moving a bot can be refused, in words a user can act on', () => {
    expect(describeError(new ApiError(422, 'SAME_EXCHANGE_ACCOUNT', 'x'))).toMatch(/החלפת מפתח/);
    expect(describeError(new ApiError(409, 'SIGNAL_IN_PROGRESS', 'x'))).toMatch(
      /עוד לא בוצעה.*לחצו שוב/,
    );
    expect(describeError(new ApiError(409, 'ACCOUNT_CHANGED_CONCURRENTLY', 'x'))).toMatch(
      /השתנה בינתיים/,
    );
  });

  it('explains the guide errors an admin can hit', () => {
    expect(describeError(new ApiError(409, 'GUIDE_VERSION_CONFLICT', 'x'))).toMatch(/מישהו אחר/);
    expect(describeError(new ApiError(415, 'UNSUPPORTED_IMAGE_TYPE', 'x'))).toMatch(/PNG, JPEG/);
    expect(describeError(new ApiError(400, 'GUIDE_IMAGE_UNKNOWN', 'x'))).toMatch(/תמונות|תמונה/);
  });

  it('explains the two legal refusals in words a person can act on', () => {
    expect(describeError(new ApiError(409, 'LEGAL_VERSION_OUTDATED', 'raw'))).toContain('רעננו');
    expect(describeError(new ApiError(403, 'LEGAL_CONSENT_REQUIRED', 'raw'))).toContain(
      'תנאי השימוש',
    );
  });

  it('explains a dead address-claim link, and where to get another', () => {
    const message = describeError(new ApiError(400, 'INVALID_ADDRESS_CLAIM_TOKEN', 'raw'));
    expect(message).toContain('קישור חדש');
    expect(message).toContain('הרשמה');
  });

  it('explains the two ways the data-export link can be refused', () => {
    expect(describeError(new ApiError(400, 'INVALID_DATA_EXPORT_TOKEN', 'raw'))).toContain(
      'קישור חדש',
    );
    expect(describeError(new ApiError(429, 'DATA_EXPORT_COOLDOWN', 'raw'))).toContain('המתינו רגע');
  });

  it('explains each way deleting the account can be refused, in words a person can act on', () => {
    expect(describeError(new ApiError(400, 'INVALID_DELETE_ACCOUNT_TOKEN', 'raw'))).toContain(
      'קישור חדש',
    );
    expect(describeError(new ApiError(429, 'DELETE_ACCOUNT_COOLDOWN', 'raw'))).toContain(
      'המתינו רגע',
    );
    expect(describeError(new ApiError(403, 'ADMIN_ACCOUNT_NOT_DELETABLE', 'raw'))).toContain(
      'חשבון מנהל',
    );
    expect(describeError(new ApiError(409, 'DELETION_IN_PROGRESS', 'raw'))).toContain(
      'המחיקה תושלם בקרוב',
    );
    expect(describeError(new ApiError(409, 'EMAIL_CHANGE_UNDO_PENDING', 'raw'))).toContain(
      'הוחלפה לאחרונה',
    );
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

describe('describeError - two-factor', () => {
  it.each([
    ['INVALID_TWO_FACTOR_CODE', /שגוי או שכבר שומש/],
    ['TWO_FACTOR_CODE_REQUIRED', /אימות דו-שלבי/],
    ['SIGN_IN_EXPIRED', /יש להתחבר מחדש/],
    ['TWO_FACTOR_REQUIRED', /להפעיל אימות דו-שלבי/],
    ['TWO_FACTOR_ALREADY_ON', /כבר מופעל/],
    ['TWO_FACTOR_NOT_ON', /אינו מופעל/],
    ['TWO_FACTOR_SETUP_EXPIRED', /ההגדרה פגה/],
  ])('has a Hebrew sentence for %s', (code, pattern) => {
    expect(describeError(new ApiError(400, code, 'x'))).toMatch(pattern);
    expect(describeError(new ApiError(400, code, 'x'))).not.toBe(GENERIC_ERROR_MESSAGE);
  });

  it('never repeats the server text', () => {
    expect(
      describeError(new ApiError(400, 'INVALID_TWO_FACTOR_CODE', 'Secret server text')),
    ).not.toMatch(/Secret/);
  });
});

describe('describeError - the conversation with the support', () => {
  it('has words of its own for each code, never the status’s', () => {
    expect(describeError(new ApiError(429, 'CONTACT_DAILY_LIMIT', 'x'))).toMatch(/להיום/);
    expect(describeError(new ApiError(429, 'TOO_MANY_REQUESTS', 'x'))).not.toMatch(/להיום/);
    expect(describeError(new ApiError(503, 'REPLY_NOT_RECORDED', 'x'))).toMatch(/יומן האבטחה/);
    expect(describeError(new ApiError(503, 'SERVICE_UNAVAILABLE', 'x'))).not.toMatch(/יומן האבטחה/);
    expect(describeError(new ApiError(409, 'CONTACT_THREAD_CLOSED', 'x'))).toMatch(/טופלה/);
    expect(describeError(new ApiError(409, 'CONTACT_NO_THREAD', 'x'))).toMatch(/במייל/);
  });

  it('never echoes the server’s own text for them', () => {
    for (const code of [
      'CONTACT_DAILY_LIMIT',
      'REPLY_NOT_RECORDED',
      'CONTACT_THREAD_CLOSED',
      'CONTACT_NO_THREAD',
    ]) {
      expect(describeError(new ApiError(409, code, 'SERVER SECRET TEXT'))).not.toMatch(/SERVER/);
    }
  });
});
