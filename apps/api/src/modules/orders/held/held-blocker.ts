import { botAcceptsSignals, type BotStatus, type OrderSkipReason } from '@app/shared';
import { isSet } from '../../../platform/is-set.js';

/** What the check needs to know about a held order. */
export interface HeldOrderFacts {
  readonly exchange: string;
  readonly network: string;
  readonly accountExchangeUid: string;
  /** Set for an order made from an approved proposal: it was made for a MANUAL bot. */
  readonly approvedAt?: Date | null | undefined;
}

/** What the check needs to know about its bot. */
export interface HeldOrderBot {
  readonly status: string;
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
