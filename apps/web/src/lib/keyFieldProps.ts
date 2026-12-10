/**
 * Attributes for the two fields where a person types an exchange API key and its secret (the new-bot form and the key replacement).
 * These are NOT the person's own sign-in: a browser or a password manager must never put the saved e-mail or password of this site
 * there. `autoComplete="off"` alone is ignored for a password field (Chrome fills the saved login, and the text field before it
 * as the "username"), so the secret says it is a NEW password - the one value a browser does not fill from a saved login - and
 * both fields carry the opt-out attributes the common password managers read.
 */
export const API_KEY_FIELD_PROPS = {
  autoComplete: 'off',
  autoCorrect: 'off',
  spellCheck: false,
  'data-1p-ignore': true,
  'data-lpignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
} as const;

/** The secret: a "new password" for the browser's autofill, which keeps the saved login of this site out of it. */
export const API_SECRET_FIELD_PROPS = {
  ...API_KEY_FIELD_PROPS,
  autoComplete: 'new-password',
} as const;
