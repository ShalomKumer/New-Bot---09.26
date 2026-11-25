import { createHmac } from 'node:crypto';
import type { HydratedDocument } from 'mongoose';
import type { Connection } from './connection.model.js';

/** Makes the tag of the sub-account a bot runs on. Built once, from the key of the site. */
export type AccountTagger = (
  connection: Pick<HydratedDocument<Connection>, '_id' | 'account'>,
) => string;

/**
 * An opaque tag of WHICH sub-account a bot runs on. It changes when the bot is moved and not when a key is replaced. A page hands it back to
 * say "this is the account I showed the user", so a move confirmed on a stale screen is refused instead of leaving funds behind on an account
 * the user never saw. The exchange's own id is never sent, and the tag is an HMAC-SHA256 under a key derived from `ENCRYPTION_KEY` with a label
 * of its own (the way a deleted account's address is kept, `account-erasure.ts`): an exchange id is short, and a plain hash of it could be
 * guessed back out of a tag pasted into a ticket or a log. The input is a JSON array, so no choice of values can make two accounts write the same
 * text; it names the bot, the exchange, the network and the id, so the same number on the testnet and on the real exchange is two tags.
 *
 * Every tag changes once when this is deployed: a switch page that was open at that moment is refused once, and shows the bot again.
 */
export const createAccountTagger = (encryptionKey: Buffer): AccountTagger => {
  const key = createHmac('sha256', encryptionKey).update('connection:account-tag').digest();
  return ({ _id, account }) =>
    createHmac('sha256', key)
      .update(
        JSON.stringify([_id.toString(), account.exchange, account.network, account.exchangeUid]),
        'utf8',
      )
      .digest('hex')
      .slice(0, 32);
};
