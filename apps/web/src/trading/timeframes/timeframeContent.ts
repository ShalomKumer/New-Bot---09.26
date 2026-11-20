// The words of the time-frame select and of the editor of its list, as data (docs/design/trading.md, round 4, "The time frame: a select
// with an editable list"). One list for the whole site, kept on the server; the editor changes a draft and nothing is saved until its own
// button.

import { TIMEFRAME_LIMITS } from '@app/shared';
import { timeframeWords } from './timeframeWords.js';

/** A Latin example in an isolate: beside Hebrew words, a comma between two examples would otherwise be reordered ("15m ,4h"). */
const ltr = (text: string): string => `⁦${text}⁩`;
const examples = (values: readonly string[]): string => values.map(ltr).join(', ');

export const TIMEFRAME_LABEL = 'טווח זמן';
export const TIMEFRAME_PLACEHOLDER = 'בחרו טווח זמן';
/** A value the strategy holds that is no longer in the list: it stays, and is marked. */
export const NOT_IN_LIST = 'לא ברשימה';

export const EDIT_LIST = 'עריכת הרשימה';
export const EDITOR_TITLE = 'רשימת טווחי הזמן';
export const EDITOR_INTRO = 'הרשימה אחת לכל האתר. שינוי בה לא משנה אסטרטגיות שכבר קיימות.';
export const ADD_FIELD_LABEL = 'טווח חדש';
export const ADD_FIELD_HINT = `בפורמט של TradingView, לדוגמה ${examples(['15m', '4h', '1D', '1W'])} או ${ltr('1M')}.`;
export const ADD_BUTTON = 'הוספה';
export const REMOVE_BUTTON = 'הסרה';
export const SAVE_LIST = 'שמירת הרשימה';
export const SAVING_LIST = 'שומרים…';
export const CANCEL_EDIT = 'ביטול';

export const LOADING_LIST = 'טוענים את רשימת הטווחים…';
export const LOAD_LIST_FAILED = 'לא הצלחנו לטעון את רשימת הטווחים.';
export const RETRY_LOAD = 'לנסות שוב';
export const SAVE_LIST_FAILED = 'לא הצלחנו לשמור את הרשימה. הקשר נפל או שהשרת לא ענה, נסו שוב.';
export const SAVED_NOTE = 'הרשימה נשמרה.';

export const REMOVE_BLOCKED = `חייב להישאר לפחות ${
  TIMEFRAME_LIMITS.min === 1 ? 'טווח אחד' : `${TIMEFRAME_LIMITS.min} טווחים`
} ברשימה`;
export const ADD_BLOCKED = `ברשימה כבר ${TIMEFRAME_LIMITS.max} טווחים`;

export const EMPTY_ERROR = 'נא להזין טווח זמן';
export const FORMAT_ERROR = `הפורמט חייב להיות כמו ${examples(['1m', '15m', '4h', '1D'])} או ${ltr('1W')}`;
export const DIGITS_ERROR = `אפשר עד ${TIMEFRAME_LIMITS.maxDigits} ספרות, לדוגמה ${ltr('999m')}`;
export const DUPLICATE_ERROR = 'הטווח הזה כבר ברשימה';

/** The state of the draft said aloud (a polite line; the page redraws nothing the person could miss). */
export const addedNote = (value: string): string =>
  `הטווח ${timeframeWords(value)} נוסף לטיוטה. הרשימה תתעדכן רק אחרי השמירה.`;
export const removedNote = (value: string): string =>
  `הטווח ${timeframeWords(value)} הוסר מהטיוטה. הרשימה תתעדכן רק אחרי השמירה.`;
/** The button that removes a value, named in full for a screen reader. */
export const removeLabel = (value: string): string => `הסרה של הטווח ${timeframeWords(value)}`;

/** What the create page says when the value the form held was removed from the list. */
export const clearedNote = (value: string): string =>
  `הטווח ${timeframeWords(value)} הוסר מהרשימה, ולכן הבחירה בטופס התנקתה. בחרו טווח אחר.`;
