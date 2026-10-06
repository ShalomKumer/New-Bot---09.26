/** True for a MongoDB duplicate-key error (E11000), typically from a unique index. */
export const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: unknown }).code === 11000;

/**
 * True when `error` is a duplicate-key error from the unique index that covers `field`. A
 * collection with two unique indexes needs this to tell the caller which rule was hit.
 */
export const isDuplicateKeyOn = (error: unknown, field: string): boolean => {
  if (!isDuplicateKeyError(error)) return false;
  const pattern = (error as { keyPattern?: unknown }).keyPattern;
  return typeof pattern === 'object' && pattern !== null && field in pattern;
};
