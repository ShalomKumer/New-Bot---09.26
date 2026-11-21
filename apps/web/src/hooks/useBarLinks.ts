import { MESSAGES_LINK } from '../conversation/content.js';
import { useAuth } from '../contexts/AuthContext.js';
import { useProductLinks } from './useProductLinks.js';

/** One link of the new bar: where it goes, what it says, and whether it carries the bar's number (a bell, a count and words). */
export interface BarLink {
  readonly to: string;
  readonly label: string;
  readonly sign?: true;
}

/** The person's own conversations with the support (docs/design/support-thread.md). */
const MY_MESSAGES: BarLink = { to: '/messages', label: MESSAGES_LINK, sign: true };

/**
 * The links of the bar of the new look. A visitor has none (`null`: no links and no menu button). A verified account gets the product
 * links, and then either the operator's - an admin with two-factor, whose "פניות" carries the number of conversations that wait for the
 * support, and who has no room for a seventh link - or "הפניות שלי", which carries the number of the person's own new answers. An
 * account that has not verified its address gets that one link alone: it often writes about the verification itself, and the answer
 * stays on the site (the user, 2026-11-21).
 */
export const useBarLinks = (): readonly BarLink[] | null => {
  const { user } = useAuth();
  const product = useProductLinks();
  if (user === null) return null;
  if (product === null) return [MY_MESSAGES];

  const operator = product.some((link) => link.to === '/admin/messages');
  return operator
    ? product.map((link): BarLink =>
        link.to === '/admin/messages' ? { ...link, sign: true } : link,
      )
    : [...product, MY_MESSAGES];
};
