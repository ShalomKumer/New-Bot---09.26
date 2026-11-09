import { Alert } from '../../components/ui/Alert.js';

/** What the user takes on by starting - shown before the last click, wherever that click is. */
export const StartNotice = () => (
  <Alert tone="info">
    הבוט פועל רק כל עוד האתר מחובר לתת-החשבון שלכם: אם תשנו את המפתח או ההרשאות, הוא לא יוכל לפעול.
    אם מנהל ישבית את האסטרטגיה, הבוט יופסק. בכל מקרה שהבוט לא פועל, האתר לא מבצע עבורכם כניסות
    ויציאות מפוזיציות, וניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותכם.
  </Alert>
);
