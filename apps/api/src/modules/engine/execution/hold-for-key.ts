import type { Logger } from '../../../platform/logger.js';
import type { AuditService } from '../../audit/audit.service.js';
import { announceHold } from '../outage/hold-order.js';
import type { OrderRecord } from './execution-context.js';
import { holdRefusedOrder } from './order-writes.js';

/**
 * Hands an order the exchange refused for its key to its owner (docs/engine.md, ADR-10): `held` with the reason `key_rejected`, instead of
 * ending `rejected`. It is called only after the refusal stopped the bot (`pauseForRejectedKey` said `paused`), so what the owner is told - the
 * bot stopped, and the order waits for them - is true. From `pending` (the key was refused before anything was sent) or from `submitted` (the
 * refusal proves no order exists). Logged, on the record, and mailed by `announceHold`. False: the order was moved or erased meanwhile.
 */
export const holdForKey = async (
  order: OrderRecord,
  from: 'pending' | 'submitted',
  ctx: { readonly logger: Logger; readonly audit: AuditService; readonly now: () => Date },
): Promise<boolean> => {
  const at = ctx.now();
  const written = await holdRefusedOrder(order, from, at);
  if (written) await announceHold({ order, reason: 'key_rejected', at, ctx });
  return written;
};
