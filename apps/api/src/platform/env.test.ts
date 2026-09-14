import { describe, expect, it } from 'vitest';
import { EnvValidationError, parseEnv } from './env.js';

const valid = { CORS_ORIGINS: 'http://localhost:5173' } satisfies NodeJS.ProcessEnv;

describe('parseEnv', () => {
  it('applies safe defaults for optional settings', () => {
    const env = parseEnv({ ...valid });
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.LOG_LEVEL).toBe('info');
  });

  it('parses a list of allowed origins', () => {
    const env = parseEnv({
      ...valid,
      CORS_ORIGINS: 'http://localhost:5173, https://app.example.com ',
    });
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173', 'https://app.example.com']);
  });

  it('refuses to start without an origin allowlist', () => {
    // The old platform defaulted to allowing every origin. That must be impossible now.
    expect(() => parseEnv({})).toThrow(EnvValidationError);
    expect(() => parseEnv({ CORS_ORIGINS: '' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ CORS_ORIGINS: '  ,  ,' })).toThrow(EnvValidationError);
  });

  it('rejects origins that are not real URLs', () => {
    expect(() => parseEnv({ CORS_ORIGINS: 'not-a-url' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ CORS_ORIGINS: 'http://ok.com,nope' })).toThrow(EnvValidationError);
  });

  it('rejects out-of-range and non-numeric ports', () => {
    expect(() => parseEnv({ ...valid, PORT: '0' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, PORT: '-1' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, PORT: '70000' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, PORT: '3000.5' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, PORT: 'abc' })).toThrow(EnvValidationError);
  });

  it('rejects an unknown NODE_ENV instead of guessing', () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: 'staging' })).toThrow(EnvValidationError);
  });

  it('names the offending variable so the problem is findable', () => {
    try {
      parseEnv({ ...valid, NODE_ENV: 'staging' });
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as EnvValidationError).message).toContain('NODE_ENV');
    }
  });

  it('never echoes a rejected value, whatever kind of mistake it is', () => {
    // A bad env value is very often a secret (a pasted key, a connection string).
    // If it reached the error message it would land in crash logs forever.
    const secret = 'super-secret-value-do-not-log';
    const badInputs: NodeJS.ProcessEnv[] = [
      { ...valid, NODE_ENV: secret },
      { ...valid, LOG_LEVEL: secret },
      { ...valid, PORT: secret },
      { CORS_ORIGINS: secret },
      { CORS_ORIGINS: `http://ok.com,${secret}` },
    ];

    for (const input of badInputs) {
      try {
        parseEnv(input);
        expect.unreachable(`should have rejected ${JSON.stringify(Object.keys(input))}`);
      } catch (error) {
        expect(error).toBeInstanceOf(EnvValidationError);
        const { message, issues } = error as EnvValidationError;
        expect(message).not.toContain(secret);
        for (const issue of issues) {
          expect(issue).not.toContain(secret);
        }
      }
    }
  });

  it('reports every problem at once, not just the first', () => {
    try {
      parseEnv({ NODE_ENV: 'staging', PORT: 'abc' });
      expect.unreachable('should have thrown');
    } catch (error) {
      const { issues } = error as EnvValidationError;
      expect(issues.length).toBeGreaterThanOrEqual(3);
      expect(issues.join('\n')).toContain('CORS_ORIGINS');
    }
  });

  it('returns a frozen object so config cannot be mutated at runtime', () => {
    const env = parseEnv({ ...valid });
    expect(Object.isFrozen(env)).toBe(true);
  });
});
