import { MESSAGES_LINK } from '../conversation/content.js';
import { useAuth } from '../contexts/AuthContext.js';
import { useProductLinks } from './useProductLinks.js';

/** Which of the bar's numbers a link carries: the conversations with the support, or the proposals that wait for the person's decision. */
export type BarSignKind = 'messages' | 'proposals';

/** One link of the new bar: where it goes, what it says, and which number (a count and words) it carries, if any. */
export interface BarLink {
  readonly to: string;
  readonly label: string;
  readonly sign?: BarSignKind;
}

/** The person's own conversations with the support (docs/design/support-thread.md). */
const MY_MESSAGES: BarLink = { to: '/messages', label: MESSAGES_LINK, sign: 'messages' };

/** "בוטים" carries the number of proposals that wait (docs/design/data-pages.md, rule 27): it is where the person already is. */
const withProposalsSign = (links: readonly BarLink[]): BarLink[] =>
  links.map((link): BarLink => (link.to === '/bots' ? { ...link, sign: 'proposals' } : link));

/**
 * The links of the bar of the new look. A visitor has none (`null`: no links and no menu button). A verified account gets the product
 * links, and then either the operator's - an admin with two-factor, whose "פניות" carries the number of conversations that wait for the
 * support, and who has no room for a seventh link - or "הפניות שלי", which carries the number of the person's own new answers. "בוטים"
 * carries the number of proposals that wait for the person. An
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
    ? withProposalsSign(
        product.map((link): BarLink =>
          link.to === '/admin/messages' ? { ...link, sign: 'messages' } : link,
        ),
      )
    : [...withProposalsSign(product), MY_MESSAGES];
};
