/**
 * Shown above the public pages (the home page, the help page) while the words are a draft. ONE text and one switch: set it to
 * null when a lawyer approved the words - not before - and every page that shows it follows.
 *
 * It says nothing about whether the site trades with real money: that is a setting of the server (`REAL_MONEY_OPEN`), which a
 * static page cannot know, and a sentence that is true today and false the day the switch is opened is a claim the site cannot
 * back (iron rule H1). Where the money is real the pages that start a bot say so, in their own words.
 */
export const SERVICE_NOTICE: string | null =
  'האתר עדיין בבנייה: הנוסח כאן טיוטה לבדיקת עורך דין. הוא אינו ייעוץ משפטי או פיננסי.';
