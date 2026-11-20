import { SeriousNote } from '../../dna/ui/feedback/SeriousNote.js';

/**
 * What the person takes on by starting - the three sentences, in the serious zone's mark, shown before the last click, wherever that
 * click is (docs/design/trading.md, round 2).
 */
export const StartNotice = () => (
  <SeriousNote>
    הבוט פועל רק כל עוד האתר מחובר לתת-החשבון שלכם: אם תשנו את המפתח או ההרשאות, הוא לא יוכל לפעול.
    אם מנהל ישבית את האסטרטגיה, הבוט יופסק. בכל מקרה שהבוט לא פועל, האתר לא מבצע עבורכם כניסות
    ויציאות מפוזיציות, וניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותכם.
  </SeriousNote>
);
