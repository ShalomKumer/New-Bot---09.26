import { describe, expect, it } from 'vitest';
import { createTestEnv } from '../test/helpers.js';
import { createLogger } from './logger.js';

const logged = (fields: Record<string, unknown>): string => {
  let out = '';
  const logger = createLogger(createTestEnv({ LOG_LEVEL: 'info' }), {
    write: (chunk: string) => {
      out += chunk;
    },
  });
  logger.info(fields, 'something happened');
  return out;
};

describe('createLogger', () => {
  it.each([
    'password',
    'currentPassword',
    'newPassword',
    'twoFactorCode',
    'twoFactorSecret',
    'twoFactorBackupCodes',
    'backupCodes',
    'otpauthUrl',
    'apiSecret',
    'refreshToken',
  ])('never writes %s, at the top level or one level down', (field) => {
    const secret = 'S3CR3T-VALUE-123456';

    const flat = logged({ [field]: secret });
    const nested = logged({ body: { [field]: secret } });

    expect(flat).not.toContain(secret);
    expect(nested).not.toContain(secret);
    expect(flat).toContain('[redacted]');
    expect(nested).toContain('[redacted]');
  });

  it('keeps the fields that are not secrets', () => {
    expect(logged({ userId: 'u-1' })).toContain('u-1');
  });
});
