/** `?error=` codes the Google callback may send us (docs/google-oauth.md). */
const byCode: Readonly<Record<string, string>> = {
  cancelled: 'ההתחברות עם Google בוטלה',
  invalid_state: 'ההתחברות עם Google פגה. נסו שוב',
  google_failed: 'Google לא אישר את ההתחברות. נסו שוב',
  email_unverified: 'כתובת האימייל בחשבון Google הזה אינה מאומתת',
  link_required:
    'כבר קיים חשבון עם האימייל הזה. התחברו עם הסיסמה ואמתו את האימייל כדי לחבר את Google',
  account_suspended: 'החשבון מושעה. פנו אלינו לפרטים',
  server_error: 'משהו השתבש בהתחברות עם Google. נסו שוב',
};

export const describeGoogleError = (code: string | null): string | undefined => {
  if (code === null || code === '') return undefined;
  return byCode[code] ?? 'ההתחברות עם Google נכשלה. נסו שוב';
};
