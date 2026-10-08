import { useAuth } from '../contexts/AuthContext.js';

export interface AdminAccess {
  /** An admin who may act as one: the API closes every admin route to an admin without two-factor. */
  readonly isAdmin: boolean;
  /** An admin who cannot yet, because two-factor is not on. They are sent to turn it on. */
  readonly needsTwoFactor: boolean;
}

/**
 * Presentation only - `requireRole` on the API is the boundary. It keeps the pages from calling
 * admin routes that are certain to be refused, and lets them say what to do instead.
 */
export const useAdminAccess = (): AdminAccess => {
  const { user } = useAuth();
  const admin = user !== null && user.role === 'admin';
  return {
    isAdmin: admin && user.twoFactorEnabled,
    needsTwoFactor: admin && !user.twoFactorEnabled,
  };
};
