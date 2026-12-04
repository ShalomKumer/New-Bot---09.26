import type { Types } from 'mongoose';
import { PROPOSAL_WARN_AFTER_MS, type ProposalState } from '@app/shared';
import { OrderModel, ProposalModel, type Proposal } from '../../../platform/db/models.js';
import { isDuplicateKeyOn } from '../../../platform/db/mongo-errors.js';
import type { EligibleConnection, FanOutSignal } from '../fan-out/eligible-connections.js';
import { botMayHoldCoin } from './may-hold-coin.js';

/** What `settleProposal` did for a signal and a bot. */
export type SettleOutcome =
  /** The proposal waits. */
  | 'waiting'
  /** The proposal waits, and the one before it was replaced: by a signal of the same side, or - a sell shown to a bot that may hold the coin - of the other. */
  | 'replaced_older'
  /** A signal of the other side arrived: the waiting proposal and this one cancel each other. Nothing waits. */
  | 'cancelled_out'
  /** An older signal arrived after a newer proposal: it is recorded as replaced and changes nothing. */
  | 'late'
  /** This signal already has its proposal for this bot: nothing is written. */
  | 'exists';

/** How many times the decision is made again when another writer moved the waiting proposal under it. */
const MAX_ROUNDS = 6;

/** The proposal as a new row, made for this signal and bot, in the state it ends in. */
const newProposal = (
  signal: FanOutSignal,
  bot: EligibleConnection,
  state: ProposalState,
  now: Date,
  closedBy?: Types.ObjectId,
) => ({
  signalId: signal._id,
  connectionId: bot.connectionId,
  userId: bot.userId,
  strategyId: signal.botId,
  exchange: bot.exchange,
  network: bot.network,
  symbol: signal.symbol,
  side: signal.action,
  price: signal.price,
  accountExchangeUid: bot.exchangeUid,
  accountLabel: bot.accountLabel,
  signalReceivedAt: signal.receivedAt,
  warnAt: new Date(signal.receivedAt.getTime() + PROPOSAL_WARN_AFTER_MS),
  state,
  ...(state === 'waiting' ? {} : { decidedAt: now }),
  ...(closedBy === undefined ? {} : { closedBy }),
});

/** Whether the waiting proposal came from a signal LATER than this one (the order the signals were received in, ties by id). */
const isNewerThan = (
  waiting: Pick<Proposal, 'signalReceivedAt' | 'signalId'>,
  signal: FanOutSignal,
) =>
  waiting.signalReceivedAt.getTime() > signal.receivedAt.getTime() ||
  (waiting.signalReceivedAt.getTime() === signal.receivedAt.getTime() &&
    waiting.signalId.toString() > signal._id.toString());

/**
 * Closes the waiting proposal in ONE guarded update: it moves only while it is still `waiting`. Zero rows changed means another writer won
 * (an approval, a skip, a cancel), so the caller decides again from what is there now.
 */
const closeWaiting = async (
  proposalId: Types.ObjectId,
  state: 'replaced' | 'cancelled_out',
  by: Types.ObjectId,
  now: Date,
): Promise<boolean> => {
  const result = await ProposalModel.updateOne(
    { _id: proposalId, state: 'waiting' },
    { $set: { state, closedBy: by, decidedAt: now } },
  );
  return result.modifiedCount === 1;
};

/**
 * What a manual bot gets for a signal (docs/engine.md, "Manual mode", and the table of what a new signal does to the one that waits).
 *
 * The bot has at most one waiting proposal, and it never expires by time (ADR-11): it waits for a decision or for a signal. A signal of the SAME
 * side as the waiting one replaces it; of the OTHER side, the two cancel each other and nothing waits (the buy was never done, so there is
 * nothing to sell; a sell that was not done leaves the coin where it was). ONE exception: a SELL that arrives while an unapproved BUY waits, for
 * a bot that MAY still hold the coin (`botMayHoldCoin`, read from its own orders): the buy is closed as `replaced` - never `cancelled_out`, or a
 * run repeated after a crash would end the sell that way too - and the sell waits, so the way out of the position is shown.
 *
 * It is a loop of guarded updates, never a sequence: the waiting proposal moves only `{state: 'waiting'}`, and when it did not move (an
 * approval won the race) the whole decision is made again from what is there now. Both writes carry the signal that closed the old one
 * (`closedBy`), so a run that is repeated after a crash between the two writes ends the new proposal the way the first run would have:
 * a duplicate on the (signal, bot) index means "already done", a duplicate on the one-waiting-per-bot index means "decide again".
 *
 * The caller has already seen to the order of signals: no earlier signal of this strategy is still open.
 */
export const settleProposal = async ({
  signal,
  bot,
  now,
}: {
  signal: FanOutSignal;
  bot: EligibleConnection;
  now: Date;
}): Promise<SettleOutcome> => {
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    if (
      (await ProposalModel.exists({ signalId: signal._id, connectionId: bot.connectionId })) !==
      null
    ) {
      return 'exists';
    }
    // The signal already made an ORDER for this bot (it was automatic when a first run of the fan-out got that far, and was made manual before
    // this run): an approval could not turn that order into the owner's decision, so no proposal is made for it.
    if (
      (await OrderModel.exists({ signalId: signal._id, connectionId: bot.connectionId })) !== null
    ) {
      return 'exists';
    }

    const waiting = await ProposalModel.findOne({
      connectionId: bot.connectionId,
      state: 'waiting',
    }).lean();

    try {
      if (waiting === null) {
        // Nothing waits. If the proposal this signal cancelled out is already closed (a run cut off between its two writes), this one ends
        // the same way; otherwise it waits.
        const cancelledByThis = await ProposalModel.findOne({
          connectionId: bot.connectionId,
          closedBy: signal._id,
          state: 'cancelled_out',
        })
          .select('signalId')
          .lean();
        if (cancelledByThis !== null) {
          await ProposalModel.create(
            newProposal(signal, bot, 'cancelled_out', now, cancelledByThis.signalId),
          );
          return 'cancelled_out';
        }
        await ProposalModel.create(newProposal(signal, bot, 'waiting', now));
        return 'waiting';
      }

      if (isNewerThan(waiting, signal)) {
        // An older signal that reached us late (a failed signal that was put back, a clock tie): a newer proposal already says what the
        // bot is asked, so this one is only recorded, and changes nothing.
        await ProposalModel.create(newProposal(signal, bot, 'replaced', now, waiting.signalId));
        return 'late';
      }

      if (waiting.side === signal.action) {
        if (!(await closeWaiting(waiting._id, 'replaced', signal._id, now))) continue;
        await ProposalModel.create(newProposal(signal, bot, 'waiting', now));
        return 'replaced_older';
      }

      if (
        waiting.side === 'buy' &&
        (await botMayHoldCoin({ bot, symbol: signal.symbol, before: signal.receivedAt }))
      ) {
        // The unapproved buy goes, and the sell - the way out of a position the bot may hold - waits in its place.
        if (!(await closeWaiting(waiting._id, 'replaced', signal._id, now))) continue;
        await ProposalModel.create(newProposal(signal, bot, 'waiting', now));
        return 'replaced_older';
      }

      if (!(await closeWaiting(waiting._id, 'cancelled_out', signal._id, now))) continue;
      await ProposalModel.create(newProposal(signal, bot, 'cancelled_out', now, waiting.signalId));
      return 'cancelled_out';
    } catch (error) {
      // This signal already has its proposal for this bot (another worker, or this one run twice): done.
      if (isDuplicateKeyOn(error, 'signalId')) return 'exists';
      // The bot gained a waiting proposal between the read and the write: look again.
      if (isDuplicateKeyOn(error, 'state')) continue;
      throw error;
    }
  }
  throw new Error('A proposal could not be settled: the bot kept changing under it');
};
