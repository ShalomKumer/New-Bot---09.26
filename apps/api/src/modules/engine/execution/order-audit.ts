import type { Types } from 'mongoose';
import type { AuditService } from '../../audit/audit.service.js';

/** What an audit entry about an order needs to know: which order, whose bot, and which signal. */
export interface AuditedOrder {
  readonly _id: Types.ObjectId;
  readonly connectionId: Types.ObjectId;
  readonly signalId: Types.ObjectId;
}

/** An order that ended without trading, or whose result we never learned: a change the system made to someone's bot, so it is on the record. */
export const auditOrderEnded = ({
  audit,
  order,
  action,
  status,
  reason,
}: {
  audit: AuditService;
  order: AuditedOrder;
  action: 'connection.order_failed' | 'connection.order_unconfirmed';
  status: string;
  /** Our own word for why (a failure kind or a reason code) - never the exchange's text. */
  reason: string;
}): void => {
  audit.record({
    action,
    outcome: 'failure',
    targetType: 'connection',
    targetId: order.connectionId.toString(),
    metadata: {
      orderId: order._id.toString(),
      signalId: order.signalId.toString(),
      status,
      reason,
    },
  });
};

/** An order the system handed to its owner, because the exchange did not answer: what will happen to their bot changed, so it is on the record. */
export const auditOrderHeld = ({
  audit,
  order,
  reason,
}: {
  audit: AuditService;
  order: AuditedOrder;
  /** Our own word for why (`HoldReason`). */
  reason: string;
}): void => {
  audit.record({
    action: 'connection.order_held',
    targetType: 'connection',
    targetId: order.connectionId.toString(),
    metadata: { orderId: order._id.toString(), signalId: order.signalId.toString(), reason },
  });
};

/** The exchange rejected the bot's key: its account is marked unusable, and that is on the record. */
export const auditKeyRejected = ({
  audit,
  order,
  reason,
}: {
  audit: AuditService;
  order: AuditedOrder;
  reason: string;
}): void => {
  audit.record({
    action: 'connection.key_rejected',
    outcome: 'failure',
    targetType: 'connection',
    targetId: order.connectionId.toString(),
    metadata: { orderId: order._id.toString(), reason },
  });
};
