import { botAcceptsSignals, type BotStatus } from '@app/shared';

/** What the check needs to know about the bot of a proposal. */
export interface TradableBot {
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
 * Whether a bot can still trade a proposal made for it: an active, MANUAL bot, on the very account the proposal was made for, whose key the
 * exchange has not rejected, under a strategy that takes signals, for an owner in good standing.
 *
 * The one rule for two callers, so they cannot disagree: the worker's cleanup (`engine/proposals/reconcile-proposals.ts`) cancels a waiting
 * proposal that fails it, and the approval refuses one that fails it before the worker has got round to it.
 */
export const isTradable = ({
  proposal,
  bot,
  strategyStatus,
  ownerActive,
}: {
  proposal: {
    readonly exchange: string;
    readonly network: string;
    readonly accountExchangeUid: string;
  };
  bot: TradableBot;
  strategyStatus: BotStatus | undefined;
  ownerActive: boolean;
}): boolean =>
  bot.status === 'active' &&
  bot.mode === 'manual' &&
  bot.account.isUsable &&
  bot.account.exchange === proposal.exchange &&
  bot.account.network === proposal.network &&
  bot.account.exchangeUid === proposal.accountExchangeUid &&
  strategyStatus !== undefined &&
  botAcceptsSignals(strategyStatus) &&
  ownerActive;
