// The three tabs of the account page (docs/design/account.md, round 1): by what a person came to do. Their names are also what the
// address says (`/account?tab=security`), so a page that sends someone to the account can send them to the right tab.

export const ACCOUNT_TABS = [
  { id: 'details', label: 'פרטים וסיסמה' },
  { id: 'security', label: 'אבטחה' },
  { id: 'data', label: 'מידע ומחיקה' },
] as const;

export type AccountTabId = (typeof ACCOUNT_TABS)[number]['id'];

/** The first tab: what a visit to the bare address shows. */
export const DEFAULT_ACCOUNT_TAB: AccountTabId = 'details';

/** The name of the strip of tabs, and of the index inside a tab, for a screen reader. */
export const ACCOUNT_TABS_LABEL = 'אזורי החשבון';
export const ACCOUNT_INDEX_LABEL = 'חלקי החשבון';
/** The word before "N מתוך M" in the bar of the index on a phone. */
export const ACCOUNT_INDEX_UNIT = 'קטע';

/** The tab an address names (`?tab=`); anything else - nothing, a word that is not a tab - is the first one. */
export const tabFromSearch = (value: string | null): AccountTabId =>
  ACCOUNT_TABS.find((tab) => tab.id === value)?.id ?? DEFAULT_ACCOUNT_TAB;

/** The address of the account page on a tab: the first tab needs no query. */
export const accountPath = (tab: AccountTabId = DEFAULT_ACCOUNT_TAB): string =>
  tab === DEFAULT_ACCOUNT_TAB ? '/account' : `/account?tab=${tab}`;
