import {
  validateNewPassword,
  validatePasswordConfirmation,
} from '../../lib/validation/password.js';
import { validateDisplayName } from '../../lib/validation/displayName.js';
import { validateEmail } from '../../lib/validation/email.js';

export type Field = 'displayName' | 'email' | 'password' | 'confirmation';

export type Values = Record<Field, string>;

export type Errors = Partial<Record<Field, string | undefined>>;

export const EMPTY: Values = { displayName: '', email: '', password: '', confirmation: '' };

export const LEGAL_ERROR = 'יש לאשר את תנאי השימוש ואת מדיניות הפרטיות כדי להירשם';

/** What to say when the API rejects a field the client had accepted. */
export const SERVER_FIELD_MESSAGES: Readonly<Record<'displayName' | 'email' | 'password', string>> =
  {
    displayName: 'השם אינו תקין',
    email: 'כתובת האימייל אינה תקינה',
    password: 'הסיסמה אינה עומדת בדרישות',
  };

/** The message of each field of the form that fails its rule; a field that passes has none. */
export const validate = (values: Values): Errors => ({
  displayName: validateDisplayName(values.displayName),
  email: validateEmail(values.email),
  password: validateNewPassword(values.password, values.email),
  confirmation: validatePasswordConfirmation(values.password, values.confirmation),
});

/** Whether any field of the form has a message. */
export const hasErrors = (errors: Errors): boolean =>
  Object.values(errors).some((message) => message !== undefined);
