/**
 * Lent: the words for the `?error=` codes of the Google callback are written once, here, with the sign-in pages. The
 * login page and the add-password page of the account area both come back from Google, so both read them.
 */
/** `?error=` codes the Google callback may send us (docs/google-oauth.md). */
const byCode: Readonly<Record<string, string>> = {
  cancelled: 'ההתחברות עם Google בוטלה',
  invalid_state: 'ההתחברות עם Google פגה. נסו שוב',
  google_failed: 'Google לא אישר את ההתחברות. נסו שוב',
  email_unverified: 'כתובת האימייל בחשבון Google הזה אינה מאומתת',
  link_required:
    'כבר קיים חשבון עם האימייל הזה. התחברו עם הסיסמה ואמתו את האימייל כדי לחבר את Google',
  address_held:
    'כתובת האימייל הזו הוסרה לאחרונה מחשבון קיים. אם זה החשבון שלכם, פתחו את הקישור "זו לא הייתי אני" שנשלח לתיבה הזו',
  account_suspended: 'החשבון מושעה. פנו אלינו לפרטים',
  server_error: 'משהו השתבש בהתחברות עם Google. נסו שוב',
};

/** `?error=` codes the add-password round trip may bring back to the add-password page. */
const addPasswordByCode: Readonly<Record<string, string>> = {
  cancelled: 'האימות מול Google בוטל. כדי להוסיף סיסמה צריך לאמת שוב',
  invalid_state: 'האימות מול Google פג. נסו שוב',
  google_failed: 'Google לא אישר את האימות. נסו שוב',
  email_unverified: 'כתובת האימייל בחשבון Google הזה אינה מאומתת',
  account_suspended: 'החשבון מושעה. פנו אלינו לפרטים',
  wrong_account: 'נבחר חשבון Google אחר מזה שמחובר לחשבון הזה. בחרו את החשבון שבו נרשמתם',
  password_already_set: 'לחשבון הזה כבר יש סיסמה',
  server_error: 'משהו השתבש באימות מול Google. נסו שוב',
};

/** The words for a code the Google callback brought back to the add-password page; nothing when there is no code. */
export const describeAddPasswordError = (code: string | null): string | undefined => {
  if (code === null || code === '') return undefined;
  return addPasswordByCode[code] ?? 'האימות מול Google נכשל. נסו שוב';
};

/** The words for a code the Google callback brought back to the sign-in page; nothing when there is no code. */
export const describeGoogleError = (code: string | null): string | undefined => {
  if (code === null || code === '') return undefined;
  return byCode[code] ?? 'ההתחברות עם Google נכשלה. נסו שוב';
};
