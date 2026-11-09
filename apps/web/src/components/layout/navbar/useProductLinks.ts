import { useAuth } from '../../../contexts/AuthContext.js';

/** One link to a product page: where it goes and what it says. */
export interface ProductLink {
  readonly to: string;
  readonly label: string;
}

/**
 * Links to product pages: only meaningful once the account can actually use them.
 * `null` for a visitor or an unverified user, who get no product navigation at all.
 */
export const useProductLinks = (): readonly ProductLink[] | null => {
  const { user } = useAuth();
  if (user === null || !user.emailVerified) return null;

  return [
    { to: '/strategies', label: 'אסטרטגיות' },
    { to: '/bots', label: 'בוטים' },
    // Presentation only: the API closes the admin routes to anyone but an admin with two-factor.
    ...(user.role === 'admin' && user.twoFactorEnabled
      ? [
          { to: '/admin/users', label: 'משתמשים' },
          { to: '/admin/consents', label: 'הסכמות' },
          { to: '/admin/messages', label: 'פניות' },
          { to: '/admin/audit', label: 'יומן אבטחה' },
        ]
      : []),
  ];
};
