import type { BotBalance } from '@app/shared';
import { isDecimalString } from '../../platform/money/decimal.js';

/** A coin as the exchanges name it: capital letters and digits (the model keeps the same shape). */
const ASSET_SHAPE = /^[A-Z0-9]{1,20}$/;

/** What a bot's `account` holds of the balance reader's work, as it is selected for the numbers. */
export interface StoredBalance {
  readonly balance?: {
    readonly asset?: string | null;
    readonly free?: string | null;
    readonly readAt?: Date | null;
  } | null;
  readonly balanceFailedAt?: Date | null;
}

/**
 * The balance of a bot as the numbers answer it (docs/engine.md, ADR-13), from what the balance reader stored: `null` when it never read one,
 * and also when what is stored cannot be read as a coin and an amount (a value that was written outside the reader is "never read", not a
 * number to show). `lastReadFailed` is true when the last try came after the reading, so a page can say the number may be out of date.
 */
export const balanceOf = (stored: StoredBalance | null | undefined): BotBalance | null => {
  const reading = stored?.balance;
  if (reading === null || reading === undefined) return null;
  const { asset, free, readAt } = reading;
  if (
    typeof asset !== 'string' ||
    !ASSET_SHAPE.test(asset) ||
    typeof free !== 'string' ||
    !isDecimalString(free) ||
    !(readAt instanceof Date) ||
    Number.isNaN(readAt.getTime())
  ) {
    return null;
  }
  const failedAt = stored?.balanceFailedAt;
  return {
    asset,
    free,
    readAt: readAt.toISOString(),
    lastReadFailed: failedAt instanceof Date && failedAt.getTime() > readAt.getTime(),
  };
};
