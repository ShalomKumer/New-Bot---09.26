import type { UserRole } from '@app/shared';

/**
 * An admin who may act as one: the role AND two-factor on. The role alone is what a stolen password
 * can lose to a stranger, so nothing an admin alone may do - a route, or a read inside a shared route -
 * is open to an admin without it. Every such check goes through here, so there is no second rule to drift.
 */
export const isActingAdmin = (user: {
  readonly role: UserRole;
  readonly twoFactorEnabled: boolean;
}): boolean => user.role === 'admin' && user.twoFactorEnabled;
