import type { AuditService } from '../../audit/audit.service.js';
import type { HeldOrderService } from './held.types.js';
import { createDismissHeldOrder } from './use-cases/dismiss.js';
import { createListHeldOrders } from './use-cases/list.js';
import { createResumeHeldOrder } from './use-cases/resume.js';

export type { HeldOrderService } from './held.types.js';

/** Builds the service of the orders that wait for their owner from its use cases. The clock is injectable, so a test can say what time it is. */
export const createHeldOrderService = ({
  audit,
  now = () => new Date(),
}: {
  audit: AuditService;
  now?: () => Date;
}): HeldOrderService => ({
  list: createListHeldOrders(),
  resume: createResumeHeldOrder({ audit, now }),
  dismiss: createDismissHeldOrder({ audit, now }),
});
