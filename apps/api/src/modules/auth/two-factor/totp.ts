import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Time-based one-time passwords (RFC 6238, on the HMAC-SHA1 of RFC 4226): the 6-digit code an
 * authenticator app shows. SHA-1, 6 digits and 30 seconds are what every authenticator app
 * assumes when the setup link does not say otherwise, so they are not options here.
 *
 * Plain `node:crypto`, no library: the whole algorithm is a dozen lines, and a dependency on the
 * path of every admin sign-in is worth more than that.
 */
export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;
/** A code from this many steps either side of the current one still counts (clock drift). */
export const TOTP_WINDOW_STEPS = 1;

/** 160 bits, the size RFC 4226 recommends for the shared secret. */
const SECRET_BYTES = 20;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const encodeBase32 = (bytes: Buffer): string => {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
};

/** Throws on a character outside the alphabet: a secret that does not decode is a bug, not input. */
export const decodeBase32 = (text: string): Buffer => {
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of text.replace(/=+$/, '').toUpperCase()) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error('Not a base32 string');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
};

/** A fresh shared secret, as the base32 text an authenticator app takes. */
export const generateTotpSecret = (): string => encodeBase32(randomBytes(SECRET_BYTES));

/** The time step a moment falls in. Two moments in one step share a code. */
export const totpStepAt = (nowMs: number): number => Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);

/** RFC 4226 HOTP: the code for one counter value. */
const hotp = (secret: Buffer, counter: number): string => {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac('sha1', secret).update(message).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const binary =
    (((hmac[offset] ?? 0) & 0x7f) << 24) |
    ((hmac[offset + 1] ?? 0) << 16) |
    ((hmac[offset + 2] ?? 0) << 8) |
    (hmac[offset + 3] ?? 0);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
};

/** The code an authenticator app shows for a step. */
export const totpCodeForStep = (secretBase32: string, step: number): string =>
  hotp(decodeBase32(secretBase32), step);

const sameCode = (a: string, b: string): boolean => {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * The step a code belongs to, or `null` when it matches none of the steps in the window. Every step
 * in the window is compared, whatever the first comparisons say, so how long this takes does not
 * tell a guesser how close a guess was.
 *
 * Matching is only half of accepting a code: it can be presented twice inside its window, so the
 * caller must also refuse a step that was already used (see `two-factor.service.ts`).
 */
export const matchTotp = (secretBase32: string, code: string, nowMs: number): number | null => {
  const secret = decodeBase32(secretBase32);
  const current = totpStepAt(nowMs);
  let matched: number | null = null;
  for (let step = current - TOTP_WINDOW_STEPS; step <= current + TOTP_WINDOW_STEPS; step += 1) {
    if (sameCode(hotp(secret, step), code)) matched = step;
  }
  return matched;
};

/** The link an authenticator app opens (or a QR code carries) to add the account. */
export const otpauthUrl = (input: {
  readonly secretBase32: string;
  readonly account: string;
  readonly issuer: string;
}): string => {
  const label = `${encodeURIComponent(input.issuer)}:${encodeURIComponent(input.account)}`;
  const query = new URLSearchParams({
    secret: input.secretBase32,
    issuer: input.issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
};
