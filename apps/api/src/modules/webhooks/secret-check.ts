import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** A fixed-length digest of a value, so the comparison below never depends on how long the two secrets are. */
const digestOf = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();

/** What an alert for a key that does not exist is compared with: random, and different on every start of the process. */
const NO_SUCH_STRATEGY_DIGEST = randomBytes(32);

/** Whether the secret in an alert is the strategy's own: both are hashed first, then compared in constant time. */
export const secretsMatch = (given: string, expected: string): boolean =>
  timingSafeEqual(digestOf(given), digestOf(expected));

/** Does the same work as a comparison, for a key that does not exist, so an unknown key does not answer faster than a wrong secret. The result means nothing. */
export const spendComparison = (given: string): void => {
  timingSafeEqual(digestOf(given), NO_SUCH_STRATEGY_DIGEST);
};
