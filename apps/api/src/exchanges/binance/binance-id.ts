import { z } from 'zod';

/** The largest id Binance can write: its ids are signed 64-bit whole numbers. */
const LARGEST_ID = 2n ** 63n - 1n;

/**
 * An id as Binance writes it - an account's `uid`, an order's `orderId` - read exactly or not at all: a JavaScript number where that is
 * exact, or the `bigint` that `binance-json` made of a longer one. It comes out as its digits, which is how the site keeps and compares
 * it. A number that may have lost digits, digits inside a string, a fraction and anything past 64 bits are refused.
 */
export const binanceId = ({ atLeast }: { readonly atLeast: bigint }) =>
  z
    .union([z.number().int().safe(), z.bigint()])
    .transform((value) => BigInt(value))
    .refine((id) => id >= atLeast && id <= LARGEST_ID)
    .transform((id) => id.toString());
