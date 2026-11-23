import type { ExecutionContext, OrderRecord } from './execution-context.js';
import { resolveSubmitted } from './resolve-submitted.js';
import { sendPending } from './send-pending.js';

/**
 * One step of one order, under the bot's lock (docs/engine.md, ADR-5):
 * - `submitted` (the order may exist): the exchange is asked about it first (`resolveSubmitted`);
 * - `pending` (never sent): the checks, the size, the intent and the send (`sendPending`).
 *
 * Every write of a step is by the order's id and the state it is believed to be in, so a step that finds the order moved does nothing more.
 */
export const executeOrder = async (order: OrderRecord, ctx: ExecutionContext): Promise<void> => {
  if (order.status === 'submitted') {
    await resolveSubmitted(order, ctx);
    return;
  }
  await sendPending(order, ctx);
};
