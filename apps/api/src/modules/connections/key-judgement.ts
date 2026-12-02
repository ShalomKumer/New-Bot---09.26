import type { ExchangeNetwork } from '@app/shared';
import type { ExchangeKeyInfo } from '../../exchanges/adapter.js';
import { EXCHANGE_UID_MAX_LENGTH } from './connection.model.js';

/** What a key may not be, said in our own words (never the exchange's): the reasons a key that was read is refused. */
export type KeyRefusal =
  'withdrawal_permission' | 'cannot_trade' | 'key_too_broad' | 'key_not_ip_restricted';

/** What an adapter's answer did not say clearly enough to judge. */
export type KeyUnreadable = 'withdrawal' | 'trading' | 'scope' | 'uid';

/**
 * What the exchange's answer about a key comes to:
 * - `accepted`: a key that may trade, cannot withdraw, is of the kind the market allows, and names the account it belongs to;
 * - `refused`: the answer is clear and the key is not one we keep;
 * - `unreadable`: the answer does not say (a flag that is not a yes or a no, no reading of a real key's scope, no usable account id).
 *   Starting a bot fails closed on it. The monitor never pauses a bot for it: an adapter that glitches is not a key that was rejected.
 */
export type KeyJudgement =
  | { readonly kind: 'accepted'; readonly exchangeUid: string }
  | { readonly kind: 'refused'; readonly refusal: KeyRefusal }
  | { readonly kind: 'unreadable'; readonly what: KeyUnreadable };

/**
 * The ONE judge of what an adapter says about a key, in the order the rules are held: the withdrawal flag first, then trading, then (on the
 * real market) the key's own scope, then the account's id. Starting a bot, replacing a key, moving a bot and the account monitor all read
 * the answer through it, so the rules cannot drift apart. It looks at the answer only: nothing here calls the exchange.
 */
export const judgeKeyInfo = (info: ExchangeKeyInfo, network: ExchangeNetwork): KeyJudgement => {
  // Fail closed: only an answer that says, in so many words, that the key cannot withdraw gets past this.
  const canWithdraw: unknown = info.canWithdraw;
  if (canWithdraw === true) return { kind: 'refused', refusal: 'withdrawal_permission' };
  if (canWithdraw !== false) return { kind: 'unreadable', what: 'withdrawal' };

  const canTrade: unknown = info.canTrade;
  if (canTrade === false) return { kind: 'refused', refusal: 'cannot_trade' };
  if (canTrade !== true) return { kind: 'unreadable', what: 'trading' };

  // A key of a REAL market is held to what the key itself may do, and only an adapter that says `verified` has read it. (The testnet has no
  // key permissions to read.)
  if (network === 'mainnet') {
    const scope: unknown = info.keyScope;
    if (scope === 'too_broad') return { kind: 'refused', refusal: 'key_too_broad' };
    if (scope === 'not_ip_restricted') return { kind: 'refused', refusal: 'key_not_ip_restricted' };
    if (scope !== 'verified') return { kind: 'unreadable', what: 'scope' };
  }

  // The id the whole "one sub-account, one bot" rule rests on. An adapter that cannot say whose key this is has not verified anything.
  const reportedId: unknown = info.accountId;
  const exchangeUid = typeof reportedId === 'string' ? reportedId.trim() : '';
  if (exchangeUid === '' || exchangeUid.length > EXCHANGE_UID_MAX_LENGTH) {
    return { kind: 'unreadable', what: 'uid' };
  }
  return { kind: 'accepted', exchangeUid };
};
