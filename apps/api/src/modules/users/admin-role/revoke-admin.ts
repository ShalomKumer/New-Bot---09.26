import type { AuditAction } from '@app/shared';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { UserModel } from '../user.model.js';

/** What `revokeAdmin` did. A refusal changes nothing and writes nothing. */
export type RevokeAdminOutcome =
  | { readonly kind: 'revoked' }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'not_admin' }
  /** No other admin could act (active, with two-factor on): taking this one away would close every admin page. */
  | { readonly kind: 'last_admin' };

/**
 * The way back for an account that became an admin by mistake, or that should not be one any more: the operator, with access to the database,
 * turns it into a person again (`pnpm admin:revoke <email>`). It is the other half of `pnpm admin:grant`, and like it nothing in the product
 * can do it - an admin cannot take the role from another, or from themself, on purpose.
 *
 * It refuses to take the role from the last admin who can act: an admin without two-factor, or a suspended one, is closed out of every admin
 * route, so only an active admin with a verified address and two-factor on counts. (Whether that admin has accepted the documents in force is not
 * looked at: it changes with every new version, and a person who has not accepted yet can accept. The operator can always grant the role again from the server; this is a guard against
 * a mistyped address, not a lock.) The check and the change are two steps, not one: it is a command of one person at a console.
 *
 * Nothing else about the account changes. A request reloads the account from the database, so the role is gone from the next one on, and the
 * account keeps its sessions, its bots and its two-factor as a person's. Written to the security log under the account that lost the role, with
 * the way it was done and nothing else (no address).
 */
export const revokeAdmin = async (email: string): Promise<RevokeAdminOutcome> => {
  const user = await UserModel.findOne({ email: email.trim().toLowerCase() }).lean();
  if (user === null) return { kind: 'not_found' };
  if (user.role !== 'admin') return { kind: 'not_admin' };

  const othersWhoCanAct = await UserModel.countDocuments({
    _id: { $ne: user._id },
    role: 'admin',
    status: 'active',
    emailVerified: true,
    twoFactorEnabled: true,
  });
  if (othersWhoCanAct === 0) return { kind: 'last_admin' };

  // The role is part of the filter: an account that stopped being an admin a moment ago is not written to, and not logged, twice.
  const changed = await UserModel.updateOne(
    { _id: user._id, role: 'admin' },
    { $set: { role: 'user' } },
  );
  if (changed.modifiedCount === 0) return { kind: 'not_admin' };

  await AuditLogModel.create({
    // Written to the model directly (a script, no request): checked against the list by hand.
    action: 'admin.role_revoked' satisfies AuditAction,
    actorUserId: user._id,
    targetType: 'user',
    targetId: user._id.toString(),
    metadata: { via: 'operator_script' },
  });
  return { kind: 'revoked' };
};
