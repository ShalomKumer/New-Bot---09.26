/**
 * Shown above the public pages (the home page, the help page) while it holds a text: ONE text and one switch, and every
 * page that shows it follows. It is OFF (null) since 2026-12-10, the owner's decision. The legal pages keep their own
 * draft notice (`DRAFT_NOTICE`, another switch). To show a notice again, give it a text that is true on the day it is
 * shown (iron rule H1); the last text is in git history.
 *
 * A notice never says whether the site trades with real money: that is a setting of the server (`REAL_MONEY_OPEN`), which a
 * static page cannot know, and a sentence that is true today and false the day the switch is opened is a claim the site cannot
 * back (iron rule H1). Where the money is real the pages that start a bot say so, in their own words.
 */
export const SERVICE_NOTICE: string | null = null;
