export type Field = 'displayName' | 'password' | 'confirmation';

export type Values = Record<Field, string>;

export type Errors = Partial<Record<Field, string | undefined>>;

export const EMPTY: Values = { displayName: '', password: '', confirmation: '' };

export const LEGAL_ERROR = 'יש לאשר את תנאי השימוש ואת מדיניות הפרטיות כדי להמשיך';

export const OUTDATED_MESSAGE =
  'המסמכים עודכנו מאז שהדף נטען. פתחו שוב את הקישור מהאימייל, קראו את הנוסח העדכני ונסו שוב';

export const MISSING_MESSAGE =
  'הקישור חסר או שגוי. פתחו אותו שוב מהאימייל, או בקשו קישור חדש בהרשמה';

export type Outcome =
  | { readonly status: 'ready' }
  | { readonly status: 'working' }
  /** The link cannot work any more (spent, expired, the address was taken): another try would answer the same. */
  | {
      readonly status: 'dead';
      readonly message: string;
      /** Where the person goes from here: to sign in when the address is now somebody's, else to ask again. */
      readonly next: { readonly to: string; readonly label: string };
    }
  /** The address has no token: nothing here can work. */
  | { readonly status: 'missing' };

/** Whether any field of the form has a message. */
export const hasErrors = (errors: Errors): boolean =>
  Object.values(errors).some((message) => message !== undefined);
