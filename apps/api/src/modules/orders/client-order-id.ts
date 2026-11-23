import { createHash } from 'node:crypto';

/** How many characters of the hash the id keeps: 192 bits, far past any chance of two orders sharing one, and inside Binance's 36. */
const ID_LENGTH = 32;

/**
 * Our id for the one order of a signal on a connection. The same pair always gives the same id, so a retry - or a worker that
 * restarts after a crash - names the order it already sent, and the question to the exchange ("do you have this one?") is
 * well defined. It is a hash of the pair, not the two ids put together: two ObjectIds in hex are 48 characters and an exchange allows 36
 * (Binance: `^[A-Za-z0-9_-]{1,36}$`). The order is not symmetric: signal first, connection second.
 *
 * It is NOT a guard by itself: Binance keeps `newClientOrderId` unique only among open orders, and a market order is never open
 * for long, so only the question to the exchange stops a second order (docs/engine.md, ADR-4).
 */
export const clientOrderIdFor = (signalId: string, connectionId: string): string =>
  createHash('sha256')
    // A JSON array, so no choice of ids can make two different pairs write the same text.
    .update(JSON.stringify([signalId, connectionId]), 'utf8')
    .digest('base64url')
    .slice(0, ID_LENGTH);
