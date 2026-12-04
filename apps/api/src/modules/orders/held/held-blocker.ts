import { botAcceptsSignals, type BotStatus, type OrderSkipReason } from '@app/shared';
import { isSet } from '../../../platform/is-set.js';

/** What the check needs to know about a held order. */
export interface HeldOrderFacts {
  readonly exchange: string;
  readonly network: string;
  readonly accountExchangeUid: string;
  /** Set for an order made from an approved proposal: it was made for a MANUAL bot. */
  readonly approvedAt?: Date | null | undefined;
  /** Why it waits for its owner (`heldReasonSchema`); absent on an order held before the reason was stored. */
  readonly heldReason?: string | null | undefined;
}

/** What the check needs to know about its bot. */
export interface HeldOrderBot {
  readonly status: string;
  /** Why the bot is paused, when it is (`key_rejected` after the exchange refused its key). */
  readonly pauseReason?: string | null | undefined;
  readonly mode?: string | null | undefined;
  readonly account: {
    readonly isUsable: boolean;
    readonly exchange: string;
    readonly network: string;
    readonly exchangeUid: string;
  };
}

/**
 * Why an order that waits for its owner can no longer be renewed, or null when it can: its bot is gone, moved to another account, not on, with
 * a rejected key, or in another mode than the order was made for (an approved proposal's order for a manual bot, any other for an automatic one);
 * its strategy takes no signals; or its owner is not in good standing. The same rules a waiting proposal has (docs/engine.md, "Manual mode").
 * The first thing wrong is named, in the words an order is skipped with.
 */
export const heldBlocker = ({
  order,
  bot,
  strategyStatus,
  ownerActive,
}: {
  order: HeldOrderFacts;
  bot: HeldOrderBot | null | undefined;
  strategyStatus: string | undefined;
  ownerActive: boolean;
}): OrderSkipReason | null => {
  if (bot === null || bot === undefined) return 'connection_gone';
  if (
    bot.account.exchange !== order.exchange ||
    bot.account.network !== order.network ||
    bot.account.exchangeUid !== order.accountExchangeUid
  ) {
    return 'account_changed';
  }
  if (bot.status !== 'active') return 'bot_not_active';
  if (!bot.account.isUsable) return 'account_unusable';
  if (bot.mode !== (isSet(order.approvedAt) ? 'manual' : 'auto')) return 'mode_changed';
  if (strategyStatus === undefined || !botAcceptsSignals(strategyStatus as BotStatus)) {
    return 'bot_not_active';
  }
  if (!ownerActive) return 'owner_inactive';
  return null;
};

/**
 * Why the check of the waiting orders (`reconcileWaiting`) closes an order, or null when it stays. The same rules as `heldBlocker`, with ONE
 * exception: an order held because the exchange refused the bot's key (`heldReason` `key_rejected`, docs/engine.md, ADR-10) stays while its bot
 * is paused for that very key - the stop is the reason it waits, so it cannot also be the reason it is closed. The exception waives exactly the
 * two things the refusal itself caused (the bot is not on, its account is not usable) and nothing else: the account, the mode, the strategy and
 * the owner are still judged as they are. It keys on the bot's own `pauseReason`, never on the account being unusable - a replaced key makes the
 * account usable while the bot is still paused, and the order must stay then too.
 *
 * Only the check closes by this predicate. Renewing an order (`blockerOf`) still uses `heldBlocker`, so a key-held order cannot be sent while its
 * bot is off: it can be sent once the key is replaced and the owner turns the bot on.
 */
export const closingReason = (input: {
  order: HeldOrderFacts;
  bot: HeldOrderBot | null | undefined;
  strategyStatus: string | undefined;
  ownerActive: boolean;
}): OrderSkipReason | null => {
  const { order, bot } = input;
  const keepsForItsKey =
    bot !== null &&
    bot !== undefined &&
    order.heldReason === 'key_rejected' &&
    bot.status === 'paused' &&
    bot.pauseReason === 'key_rejected';
  if (!keepsForItsKey) return heldBlocker(input);
  return heldBlocker({
    ...input,
    bot: { ...bot, status: 'active', account: { ...bot.account, isUsable: true } },
  });
};
