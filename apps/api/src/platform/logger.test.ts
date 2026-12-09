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
    'secret',
    'webhookSecret',
  ])('never writes %s, at the top level or one level down', (field) => {
    const secret = 'S3CR3T-VALUE-123456';

    const flat = logged({ [field]: secret });
    const nested = logged({ body: { [field]: secret } });

    expect(flat).not.toContain(secret);
    expect(nested).not.toContain(secret);
    expect(flat).toContain('[redacted]');
    expect(nested).toContain('[redacted]');
  });

  it('never writes the proof of a bot check, which the access log would otherwise take from the request headers', () => {
    const proof = '0.PROOF-OF-A-BOT-CHECK-123456';

    const out = logged({
      req: { method: 'POST', headers: { 'x-bot-check': proof, accept: 'a/b' } },
    });

    expect(out).not.toContain(proof);
    expect(out).toContain('[redacted]');
    expect(out).toContain('a/b');
  });

  it("never writes where a response redirects to - the Google start carries the sign-in's state and nonce", () => {
    const target =
      'https://accounts.example/o/oauth2/v2/auth?state=STATE-123456&nonce=NONCE-123456';

    const out = logged({ res: { statusCode: 302, headers: { location: target } } });

    expect(out).not.toContain('STATE-123456');
    expect(out).not.toContain('NONCE-123456');
    expect(out).toContain('[redacted]');
    expect(out).toContain('302');
  });

  it.each(['secret', 'webhookSecret'])(
    'never writes %s two levels down, as in a request that is logged whole',
    (field) => {
      const value = 'S3CR3T-VALUE-654321';

      expect(logged({ req: { body: { [field]: value } } })).not.toContain(value);
    },
  );

  it('keeps the fields that are not secrets', () => {
    expect(logged({ userId: 'u-1' })).toContain('u-1');
  });
});
