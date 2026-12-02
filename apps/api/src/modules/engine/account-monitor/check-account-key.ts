import type { ExchangeNetwork } from '@app/shared';
import {
  ExchangeAdapterError,
  type ExchangeCredentials,
  type ExchangeKeyVerifier,
} from '../../../exchanges/adapter.js';
import { judgeKeyInfo } from '../../connections/key-judgement.js';
import type { KeyRejection } from '../execution/pause-for-rejected-key.js';

/**
 * What asking the exchange about a bot's key came to:
 * - `fine`: the key works, may trade, cannot withdraw, is of the kind the market allows, and belongs to the account the bot is on;
 * - `refused`: the exchange said no, or the answer proves the key is not what the bot needs - the one kind of answer that stops a bot;
 * - `unclear`: nothing was learned about the key (the exchange did not answer, or an answer we cannot read). `unreachable` tells the two apart:
 *   an exchange that does not answer is told to its market, and `retryAfterMs` is how long it asked us to leave it alone.
 */
export type KeyCheck =
  | { readonly kind: 'fine' }
  | { readonly kind: 'refused'; readonly reason: KeyRejection }
  | {
      readonly kind: 'unclear';
      readonly unreachable: boolean;
      readonly retryAfterMs?: number | undefined;
    };

/**
 * Asks the exchange about one bot's key and says what it means for the bot. It stops a bot ONLY for a clear refusal: the exchange rejecting the
 * key (`invalid_credentials`), a key that can withdraw or cannot trade, a real-market key whose own permissions are no longer the ones we keep,
 * or a key that now names another account. A glitch is never a refusal: `unknown`, a plain error, a flag that is not a yes or a no, a missing
 * reading of a key's scope and an unusable account id are all `unclear`, like an exchange that does not answer.
 *
 * It never logs, and nothing it returns carries the key, the secret or the exchange's text.
 */
export const checkAccountKey = async ({
  adapter,
  credentials,
  network,
  exchangeUid,
}: {
  adapter: ExchangeKeyVerifier;
  credentials: ExchangeCredentials;
  network: ExchangeNetwork;
  /** The account the bot is on: a key that now names another one is not the bot's. */
  exchangeUid: string;
}): Promise<KeyCheck> => {
  let info;
  try {
    info = await adapter.verifyApiKey(credentials);
  } catch (error) {
    if (!(error instanceof ExchangeAdapterError)) return { kind: 'unclear', unreachable: false };
    if (error.reason === 'invalid_credentials') {
      return { kind: 'refused', reason: 'invalid_credentials' };
    }
    return {
      kind: 'unclear',
      unreachable: error.reason === 'unreachable',
      retryAfterMs: error.retryAfterMs,
    };
  }

  const judgement = judgeKeyInfo(info, network);
  if (judgement.kind === 'refused') return { kind: 'refused', reason: judgement.refusal };
  if (judgement.kind === 'unreadable') return { kind: 'unclear', unreachable: false };
  if (judgement.exchangeUid !== exchangeUid) return { kind: 'refused', reason: 'other_account' };
  return { kind: 'fine' };
};
