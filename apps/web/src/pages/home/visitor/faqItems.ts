import {
  HELP_ITEMS,
  HELP_SERIOUS_IDS,
  type HelpItem,
  type HelpLink,
} from '../../../help/content.js';
import { HOME_FAQ_IDS } from '../../../home/content.js';
import { LEGAL_PATHS } from '../../../lib/legalPaths.js';

/**
 * The pages a visitor can open without signing in: the only places an answer may send them to from the home page. A link to a page
 * behind the sign-in (the strategies, the bots, the account) would land a visitor on a wall, so it is left out here - on the help page
 * it stays. The list is the routes' own (`App.tsx`); `VisitorHome.test.tsx` checks the links of the whole page against its own copy.
 */
const OPEN_TO_A_VISITOR: ReadonlySet<string> = new Set([
  '/register',
  '/login',
  '/forgot-password',
  '/help',
  '/contact',
  ...Object.values(LEGAL_PATHS),
]);

/** The links under an answer that a visitor can follow. */
export const visitorLinks = (item: HelpItem): readonly HelpLink[] =>
  (item.links ?? []).filter((link) => OPEN_TO_A_VISITOR.has(link.to));

/**
 * The help page's questions that the home page shows, in the order of `HOME_FAQ_IDS`. An id that the help page no longer has is an
 * error at once, not a question that silently goes missing; one that wears the serious zone's mark is refused (it belongs on the help
 * page, open).
 */
export const homeFaqItems = (): readonly HelpItem[] =>
  HOME_FAQ_IDS.map((id) => {
    const item = HELP_ITEMS.find((candidate) => candidate.id === id);
    if (item === undefined) throw new Error(`the help page has no question "${id}"`);
    if (HELP_SERIOUS_IDS.has(id))
      throw new Error(`"${id}" is a serious answer: it stays on the help page`);
    return item;
  });
