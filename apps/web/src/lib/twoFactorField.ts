/** The words of the field that takes the second factor, in one place for the old look and the new one. */
export const TWO_FACTOR_TEXT = {
  /** The label of the field when it takes the six digits of the authenticator app. */
  appLabel: 'קוד אימות',
  /** The label when it takes one of the ten backup codes. */
  backupLabel: 'קוד גיבוי',
  /** The hint under the field when it takes a backup code. */
  backupHint: 'אחד מעשרת הקודים ששמרתם, למשל abcde-fghjk. כל קוד טוב פעם אחת',
  /** The switch to a backup code, and the way back. */
  toBackup: 'אין לך את הטלפון? קוד גיבוי',
  toApp: 'חזרה לקוד מהאפליקציה',
} as const;
