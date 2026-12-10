import { legalPendingOf } from '../legal/legal-state.js';
import type { PublicUser, UserLike } from './auth.types.js';

/** Cuts a user down to the allowlisted fields that may leave the server (never the hash, never a secret). */
export const toPublicUser = (user: UserLike): PublicUser => ({
  id: user._id.toString(),
  email: user.email,
  displayName: user.displayName,
  role: user.role,
  status: user.status,
  emailVerified: user.emailVerified,
  twoFactorEnabled: user.twoFactorEnabled,
  hideAmounts: user.hideAmounts ?? false,
  legalPending: legalPendingOf(user),
  createdAt: user.createdAt ?? new Date(0),
});
