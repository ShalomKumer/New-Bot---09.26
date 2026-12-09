// The words of the guide editor, as data (docs/design/trading.md, round 4, "The guide editor"). Most are the old editor's own; the new ones
// are the sentences that say what a removal, a move and a full step did, and the question of leaving with changes that are not saved.

import { GUIDE_LIMITS } from '@app/shared';

export const BACK = 'חזרה';
export const SHARED_NOTE =
  'המדריך משותף לכל האסטרטגיות בבורסה הזו, וכל משתמש מחובר רואה אותו. לפני העלאת צילום מסך הסתירו בו מפתחות API, סודות, כתובות אימייל ומספרי חשבון אמיתיים.';
export const NO_STEPS = 'עדיין אין שלבים במדריך.';

export const stepName = (stepNumber: number): string => `שלב ${stepNumber}`;
export const stepTitleLabel = (stepNumber: number): string => `כותרת שלב ${stepNumber}`;
/** Where an item is, in the words of every label and button that names it ("פריט 2 בשלב 1"). */
export const itemWhere = (itemNumber: number, stepNumber: number): string =>
  `פריט ${itemNumber} בשלב ${stepNumber}`;

export const MOVE_UP = 'למעלה';
export const MOVE_DOWN = 'למטה';
export const DELETE_STEP = 'מחיקת השלב';
export const moveStepLabel = (stepNumber: number, up: boolean): string =>
  `הזזת שלב ${stepNumber} ${up ? MOVE_UP : MOVE_DOWN}`;
export const deleteStepLabel = (stepNumber: number): string => `${DELETE_STEP} (שלב ${stepNumber})`;
export const moveItemLabel = (where: string, up: boolean): string =>
  `הזזת ${where} ${up ? MOVE_UP : MOVE_DOWN}`;

export const paragraphLabel = (where: string): string => `פסקה (${where})`;
export const altLabel = (where: string): string => `תיאור התמונה, לקוראי מסך (${where})`;
/** A picture is deleted by the trash in its corner, which has no word on it, so its whole name is this ("מחיקת התמונה (פריט 2 בשלב 1)"). */
export const removeImageLabel = (where: string): string => `מחיקת התמונה (${where})`;
export const DELETE_PARAGRAPH = 'מחיקת הפסקה';

export const ADD_PARAGRAPH = 'הוספת פסקה';
export const ADD_IMAGE = 'הוספת תמונה';
export const UPLOADING = 'מעלה תמונה...';
export const addImageLabel = (stepNumber: number): string => `הוספת תמונה לשלב ${stepNumber}`;
export const ADD_STEP = 'הוספת שלב';

/** Why an add button cannot work: the step, or the guide, is as long as the API allows. */
export const STEP_FULL = `בשלב יש כבר ${GUIDE_LIMITS.maxBlocksPerStep} פריטים`;
export const GUIDE_FULL = `במדריך יש כבר ${GUIDE_LIMITS.maxSteps} שלבים`;

export const SUMMARY_TITLE = 'יש לתקן לפני השמירה:';
export const SAVE_GUIDE = 'שמירת המדריך';
export const CANCEL = 'ביטול';
export const RELOAD_LATEST = 'טעינת הגרסה העדכנית';

export const BAD_IMAGE_TYPE = 'אפשר להעלות רק תמונות PNG, JPEG או WebP';
export const imageTooBig = (maxMb: number): string =>
  `התמונה גדולה מדי. הגודל המרבי הוא ${maxMb}MB`;

/** What a removal, a move and an add say, in a note that stays on the page and in the polite line (the draft saves nothing). */
const KEPT_FOR_SAVE = 'השינוי יישמר רק עם שמירת המדריך.';
export const stepRemovedNote = (stepNumber: number): string =>
  `שלב ${stepNumber} הוסר מהטיוטה. ${KEPT_FOR_SAVE}`;
export const itemRemovedNote = (where: string): string => `${where} הוסר מהטיוטה. ${KEPT_FOR_SAVE}`;
export const stepMovedNote = (from: number, to: number): string =>
  `שלב ${from} הוזז, והוא עכשיו שלב ${to}.`;
export const itemMovedNote = (where: string, to: number): string =>
  `${where} הוזז, והוא עכשיו פריט ${to}.`;
export const stepAddedNote = (stepNumber: number): string => `נוסף שלב ${stepNumber}.`;
export const paragraphAddedNote = (stepNumber: number): string => `נוספה פסקה בשלב ${stepNumber}.`;
export const IMAGE_UPLOADING_NOTE = 'מעלה תמונה';
export const imageAddedNote = (stepNumber: number): string =>
  `התמונה נוספה לשלב ${stepNumber}. יש להוסיף לה תיאור`;

/** The question when a person leaves with changes that are not saved (the shared dialog; "להמשיך לערוך" is first and focused). */
export const LEAVE_TITLE = 'לבטל את השינויים?';
export const LEAVE_BODY = 'השינויים שלא נשמרו יימחקו, והמדריך יישאר כפי שנשמר.';
export const LEAVE_CONFIRM = 'ביטול השינויים';
export const LEAVE_CANCEL = 'להמשיך לערוך';
