import { ExchangeAdapterError } from '../../../exchanges/adapter.js';
import { ExchangeOrderError, type SymbolRules } from '../../../exchanges/exchange-order.types.js';
import { UserModel } from '../../../platform/db/models.js';
import { LOCK_MARGIN_BEFORE_SEND_MS, RECHECK_AFTER_MS } from '../engine.constants.js';
import { holdOrder } from '../outage/hold-order.js';
import { hasFailedTooOften, noteExchangeFailure } from '../outage/note-exchange-failure.js';
import { isOwnersDecision, isTooOldToRunByItself } from '../outage/dispose-waiting.js';
import { settleReturned } from '../outage/settle-returned.js';
import { isSet } from '../../../platform/is-set.js';
import type { ExecutionContext, OrderRecord } from './execution-context.js';
import { handleRefusal, rejectKey } from './handle-refusal.js';
import { failOrder, skipOrder } from './order-endings.js';
import { rescheduleOrder, writeIntent } from './order-writes.js';
import { settlePlaced } from './settle-placed.js';
import { hasEarlierOpenSignal } from './signal-order-gate.js';
import { balanceAssetFor, sizeOrder } from './size-order.js';

/** What it takes to size an order: the symbol's rules and the free balance of the asset the order uses. */
type TradingFacts =
  | { readonly kind: 'ready'; readonly rules: SymbolRules; readonly freeBalance: string }
  | { readonly kind: 'unlisted' }
  | { readonly kind: 'not_answering'; readonly retryAfterMs?: number | undefined }
  | { readonly kind: 'key_rejected' }
  | { readonly kind: 'could_not_ask' };

/** Reads the facts the order is sized from. Nothing is sent here, so a failure to ask costs nothing but a later try. */
const readTradingFacts = async (
  order: OrderRecord,
  ctx: ExecutionContext,
): Promise<TradingFacts> => {
  try {
    const rules = await ctx.adapter.getSymbolRules(order.symbol);
    if (rules === null) return { kind: 'unlisted' };
    const freeBalance = await ctx.adapter.getFreeBalance(
      ctx.credentials,
      balanceAssetFor(order.side, rules),
    );
    return { kind: 'ready', rules, freeBalance };
  } catch (error) {
    if (error instanceof ExchangeAdapterError && error.reason === 'unreachable') {
      return { kind: 'not_answering', retryAfterMs: error.retryAfterMs };
    }
    // A key the exchange rejects is the key's problem and not the market's: waiting would never help.
    if (error instanceof ExchangeAdapterError && error.reason === 'invalid_credentials') {
      return { kind: 'key_rejected' };
    }
    return { kind: 'could_not_ask' };
  }
};

/**
 * One order that was never sent, under the bot's lock: the checks that decide whether it may go out, the size, the INTENT, and the send.
 *
 * Checks, each ending the order for its own reason or leaving it to wait: it is still good (`notAfter`); every earlier signal of its strategy
 * is over (it waits otherwise); its owner is still active; the exchange lists the symbol and takes the order. The bot's own state and
 * account were checked inside the lock's claim. Then the amount (`sizeOrder`: all the dollars, or all the coin), the intent write - from
 * which the order MAY EXIST - and the call to the exchange.
 *
 * If the call fails with a refusal that proves no order exists, `handleRefusal` decides. Any other failure leaves the order `submitted`:
 * the next step asks the exchange by our id, and nothing is sent again until the exchange's own answer says it is safe.
 */
export const sendPending = async (order: OrderRecord, ctx: ExecutionContext): Promise<void> => {
  const now = ctx.now();
  const orderId = order._id.toString();

  // Sent, waited through an outage, and proved not to exist: judged like every order that waited, before it is ever sent again.
  if (isSet(order.outageStartedAt)) {
    await settleReturned(order, ctx);
    return;
  }
  // An order that failed against the exchange, or was sent, as often as one may waits for its owner: it is not sent again.
  if (hasFailedTooOften(order)) {
    await holdOrder(order, 'exchange_failures', ctx);
    return;
  }
  if (now.getTime() > order.notAfter.getTime()) {
    await skipOrder(order, 'pending', 'stale', ctx);
    return;
  }
  // The 24 hours hold at the SEND too: an order released just before them whose turn comes after them waits for its owner.
  if (isSet(order.releasedAt) && !isOwnersDecision(order) && isTooOldToRunByItself(order, now)) {
    await holdOrder(order, 'too_old', ctx);
    return;
  }
  if (
    await hasEarlierOpenSignal({
      strategyId: order.strategyId,
      signalId: order.signalId,
      signalReceivedAt: order.signalReceivedAt,
    })
  ) {
    return;
  }
  const owner = await UserModel.findById(order.userId).select('status twoFactorEnabled').lean();
  if (owner === null || owner.status !== 'active') {
    await skipOrder(order, 'pending', 'owner_inactive', ctx);
    return;
  }

  // The real market is open to every person while the site says so (`REAL_MONEY_OPEN`), and closed to all of them when it does not (the kill
  // switch): an order of that market goes nowhere then. And it is traded only while its owner's two-factor is ON, as it had to be to connect the
  // key: a person who turns it off after connecting keeps the bot but sends nothing. Asked only HERE, before a send: an order that was already
  // sent is asked about whatever the gate says (docs/engine.md, ADR-5: only the exchange's answer moves a submitted order).
  if (order.network === 'mainnet') {
    if (!ctx.realMoney.isOpen()) {
      await skipOrder(order, 'pending', 'real_money_not_allowed', ctx);
      return;
    }
    if (!owner.twoFactorEnabled) {
      await skipOrder(order, 'pending', 'two_factor_off', ctx);
      return;
    }
  }

  const facts = await readTradingFacts(order, ctx);
  if (facts.kind === 'not_answering') {
    await noteExchangeFailure({
      order,
      status: 'pending',
      retryAfterMs: facts.retryAfterMs,
      ctx,
    });
    return;
  }
  if (facts.kind === 'key_rejected') {
    await rejectKey({ order, from: 'pending', reason: 'invalid_credentials', ctx });
    return;
  }
  if (facts.kind === 'could_not_ask') {
    ctx.logger.warn(
      { orderId, reason: 'could_not_ask' },
      'The exchange could not be asked before an order',
    );
    await rescheduleOrder(order, 'pending', new Date(now.getTime() + RECHECK_AFTER_MS));
    return;
  }
  if (facts.kind === 'unlisted') {
    await failOrder(order, 'pending', { status: 'failed', failureKind: 'symbol_unsupported' }, ctx);
    return;
  }

  const decision = sizeOrder({
    side: order.side,
    rules: facts.rules,
    freeBalance: facts.freeBalance,
  });
  if (decision.kind === 'skip') {
    await skipOrder(order, 'pending', decision.reason, ctx);
    return;
  }
  if (decision.kind === 'fail') {
    await failOrder(order, 'pending', { status: 'failed', failureKind: decision.failure }, ctx);
    return;
  }
  // A step that stalled (a database failover, a machine that slept) may hold a lock that is about to lapse, or already has: another worker
  // could take the bot and send. So nothing is sent unless the lock has time to cover the request and its answer.
  if (ctx.lockMsLeft() < LOCK_MARGIN_BEFORE_SEND_MS) {
    ctx.logger.warn(
      { orderId },
      'The lock on a bot is too short to send safely: the order was not sent',
    );
    return;
  }

  // The time of the send is taken NOW, after the reads above, so that the proof time counts from the real send and not from the start of the step.
  const intentAt = ctx.now();
  const intent = await writeIntent({
    order,
    now: intentAt,
    requested:
      decision.side === 'buy'
        ? { requestedQuoteQuantity: decision.quoteAmount }
        : { requestedQuantity: decision.quantity },
    assets: { baseAsset: facts.rules.baseAsset, quoteAsset: facts.rules.quoteAsset },
  });
  if (intent === 'lost') {
    ctx.logger.warn({ orderId }, 'An order moved before it could be sent');
    return;
  }
  if (intent === 'conflict') {
    ctx.logger.error({ orderId }, 'A bot already has an order in flight: this one was not sent');
    return;
  }
  // The intent write can itself stall. If the lock is about to lapse now, nothing is sent: the order is already `submitted`, so the next step
  // asks the exchange about it (it has nothing yet) and, after the proof time, sends it again under a lock that is whole.
  if (ctx.lockMsLeft() < LOCK_MARGIN_BEFORE_SEND_MS) {
    ctx.logger.warn(
      { orderId },
      'The lock on a bot ran short while the intent was written: the order was not sent',
    );
    return;
  }

  // The order as the intent left it: the exact state every later write of this step names.
  const sent: OrderRecord = {
    ...order,
    status: 'submitted',
    attempts: order.attempts + 1,
    submittedAt: intentAt,
  };
  try {
    const placed =
      decision.side === 'buy'
        ? await ctx.adapter.placeMarketBuy(ctx.credentials, {
            symbol: order.symbol,
            clientOrderId: order.clientOrderId,
            quoteAmount: decision.quoteAmount,
          })
        : await ctx.adapter.placeMarketSell(ctx.credentials, {
            symbol: order.symbol,
            clientOrderId: order.clientOrderId,
            quantity: decision.quantity,
          });
    await settlePlaced(sent, placed, ctx);
  } catch (error) {
    if (error instanceof ExchangeOrderError && !error.outcomeUnknown) {
      await handleRefusal(sent, error, ctx);
      return;
    }
    // The outcome is unknown, or the failure is not one we can classify: the order MAY exist. It stays `submitted`, and the next step asks
    // the exchange by our id. Only the kind is logged - never the error itself, which can carry the signed request.
    ctx.logger.warn(
      {
        orderId,
        kind: error instanceof ExchangeOrderError ? error.kind : 'unclassified',
        outcomeUnknown: true,
      },
      'An order was sent and its outcome is not known',
    );
    // The exchange did not answer (a timeout, a 5xx): the market is told, and the order is asked about once it answers.
    if (error instanceof ExchangeOrderError && error.kind === 'transient') {
      await noteExchangeFailure({
        order: sent,
        status: 'submitted',
        retryAfterMs: error.retryAfterMs,
        ctx,
      });
    }
    return;
  }
  // The exchange took the order: trading works.
  await ctx.market.traded();
};
