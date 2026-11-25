import type { AuditService } from '../../../audit/audit.service.js';
import { OrderModel } from '../../order.model.js';
import { heldOrderNotWaiting, OrderDecisionNotRecordedError } from '../held.errors.js';
import type { HeldOrderService } from '../held.types.js';
import { findOwnHeld } from './find-own-held.js';

export interface DismissDependencies {
  readonly audit: AuditService;
  readonly now: () => Date;
}

/**
 * Gives up an order that waits for its owner: nothing is sent for it. One atomic update (`held` to `skipped`, by id AND owner), written to the
 * security log first. Always open, like skipping a proposal.
 */
export const createDismissHeldOrder =
  ({ audit, now }: DismissDependencies): HeldOrderService['dismiss'] =>
  async (id, userId, meta) => {
    const entry = {
      actorUserId: userId,
      targetType: 'order' as const,
      targetId: id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    };
    const refused = (reason: string): void =>
      audit.record({ action: 'order.dismiss', outcome: 'failure', ...entry, metadata: { reason } });

    const order = await findOwnHeld(id, userId, refused);

    try {
      await audit.recordStrict({
        action: 'order.dismiss',
        ...entry,
        metadata: { connectionId: order.connectionId.toString(), side: order.side },
      });
    } catch {
      throw new OrderDecisionNotRecordedError();
    }

    const result = await OrderModel.updateOne(
      { _id: order._id, userId, status: 'held' },
      { $set: { status: 'skipped', skipReason: 'dismissed_by_owner', completedAt: now() } },
    );
    if (result.modifiedCount !== 1) {
      refused('not_waiting');
      throw heldOrderNotWaiting();
    }
  };
