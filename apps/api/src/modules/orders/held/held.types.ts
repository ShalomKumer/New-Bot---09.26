import type { HeldOrderView } from '@app/shared';
import type { RequestMeta } from '../../auth/auth.types.js';

/** A person's orders that wait for them, and their two answers. */
export interface HeldOrderService {
  /** The person's own orders that wait for them, the newest alert first. */
  list(userId: string): Promise<HeldOrderView[]>;
  /** Renews one: it is sent like any order, at the market's price of that moment. Someone else's reads like a missing one. */
  resume(id: string, userId: string, meta: RequestMeta): Promise<void>;
  /** Gives one up: nothing is sent for it. */
  dismiss(id: string, userId: string, meta: RequestMeta): Promise<void>;
}
