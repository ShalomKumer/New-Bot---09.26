import { describe, expect, it } from 'vitest';
import { isOriginAllowed } from './cors.js';

const allowlist = ['https://app.example.com', 'http://localhost:5173'];

describe('isOriginAllowed', () => {
  it('allows origins on the list', () => {
    expect(isOriginAllowed(allowlist, 'https://app.example.com')).toBe(true);
    expect(isOriginAllowed(allowlist, 'http://localhost:5173')).toBe(true);
  });

  it('allows non-browser requests that carry no Origin header', () => {
    expect(isOriginAllowed(allowlist, undefined)).toBe(true);
  });

  it('blocks unknown origins', () => {
    expect(isOriginAllowed(allowlist, 'https://evil.example.com')).toBe(false);
  });

  it('blocks look-alike origins', () => {
    // These are the ones a naive `startsWith` or `includes` check would let through.
    expect(isOriginAllowed(allowlist, 'https://app.example.com.evil.com')).toBe(false);
    expect(isOriginAllowed(allowlist, 'https://evil.com/https://app.example.com')).toBe(false);
    expect(isOriginAllowed(allowlist, 'https://app.example.com:8443')).toBe(false);
  });

  it('blocks protocol and case mismatches', () => {
    expect(isOriginAllowed(allowlist, 'http://app.example.com')).toBe(false);
    expect(isOriginAllowed(allowlist, 'HTTPS://APP.EXAMPLE.COM')).toBe(false);
  });

  it('blocks empty strings and the null origin', () => {
    // `null` is what a sandboxed iframe or a file:// page sends.
    expect(isOriginAllowed(allowlist, '')).toBe(false);
    expect(isOriginAllowed(allowlist, 'null')).toBe(false);
  });

  it('blocks everything when the allowlist is empty', () => {
    expect(isOriginAllowed([], 'https://app.example.com')).toBe(false);
  });
});
