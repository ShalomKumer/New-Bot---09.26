import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button, buttonClassName } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { Layout } from '../../components/layout/Layout.js';
import { AccountDocumentsCheckbox } from '../../components/form/LegalCheckboxes.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { shownAccountVersions } from '../../legal/documents.js';
import { tokenOfHash } from './tokenOfHash.js';
import {
  PASSWORD_MIN_LENGTH,
  validateNewPassword,
  validatePasswordConfirmation,
} from '../../lib/validation/password.js';
import { validateDisplayName } from '../../lib/validation/displayName.js';

type Field = 'displayName' | 'password' | 'confirmation';
type Values = Record<Field, string>;
type Errors = Partial<Record<Field, string | undefined>>;

const EMPTY: Values = { displayName: '', password: '', confirmation: '' };

const LEGAL_ERROR = 'יש לאשר את תנאי השימוש ואת מדיניות הפרטיות כדי להמשיך';

const OUTDATED_MESSAGE =
  'המסמכים עודכנו מאז שהדף נטען. פתחו שוב את הקישור מהאימייל, קראו את הנוסח העדכני ונסו שוב';

const MISSING_MESSAGE = 'הקישור חסר או שגוי. פתחו אותו שוב מהאימייל, או בקשו קישור חדש בהרשמה';

type Outcome =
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

const hasErrors = (errors: Errors): boolean =>
  Object.values(errors).some((message) => message !== undefined);

/**
 * The page the "open an account on this address" link opens. The address it belongs to is not shown (the
 * link holds none): it is the one the mail came to. The name and the password are chosen HERE - nothing typed
 * on the registration that asked for the link is used, because that may have been someone else. Open to
 * everyone, like the reset page.
 */
export const ClaimAddressPage = () => {
  const { claimAddress } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  // Captured once, then taken out of the address bar and the history entry.
  const [token] = useState(() => tokenOfHash(location.hash));
  const [outcome, setOutcome] = useState<Outcome>(
    token === null ? { status: 'missing' } : { status: 'ready' },
  );
  const firstStatus = useRef(outcome.status);
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [agreed, setAgreed] = useState(false);
  const [legalError, setLegalError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | undefined>(undefined);

  const cleared = useRef(false);
  useEffect(() => {
    if (token === null || cleared.current) return;
    cleared.current = true;
    navigate(location.pathname, { replace: true });
  }, [token, navigate, location.pathname]);

  // The form is replaced by the outcome: hand the focus to the page, not to nowhere. (Not on load.)
  useEffect(() => {
    if (outcome.status !== 'working' && outcome.status !== firstStatus.current) focusPageHeading();
  }, [outcome.status]);

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    const invalid = invalidFieldsOf(error);
    if (invalid.size > 0) {
      const next: Errors = {};
      if (invalid.has('displayName')) next.displayName = 'השם אינו תקין';
      if (invalid.has('password')) next.password = 'הסיסמה אינה עומדת בדרישות';
      if (hasErrors(next)) {
        // The form was held while it worked: open it again, with the field that needs another try.
        setOutcome({ status: 'ready' });
        setErrors(next);
        focusFirstInvalid();
        return;
      }
    }
    // The link is spent or dead, or somebody took the address meanwhile: asking again answers the same. (A token
    // the API calls malformed - a mail client cut it short - is dead like any other.)
    if (
      invalid.has('token') ||
      (error instanceof ApiError && error.code === 'INVALID_ADDRESS_CLAIM_TOKEN')
    ) {
      setOutcome({
        status: 'dead',
        message: describeError(error),
        next: { to: '/register', label: 'להרשמה' },
      });
      return;
    }
    if (error instanceof ApiError && error.code === 'EMAIL_TAKEN') {
      setOutcome({
        status: 'dead',
        message: describeError(error),
        next: { to: '/login', label: 'להתחברות' },
      });
      return;
    }
    setOutcome({ status: 'ready' });
    // "Reload the page" is the usual advice for old documents, but here it would lose the link: it is out of the
    // address bar already. Only the mail has it.
    setFormError(
      error instanceof ApiError && error.code === 'LEGAL_VERSION_OUTDATED'
        ? OUTDATED_MESSAGE
        : describeError(error),
    );
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (token === null || outcome.status === 'working') return;
    setFormError(undefined);

    const next: Errors = {
      displayName: validateDisplayName(values.displayName),
      // The address is not known here: the server also refuses a password that contains it.
      password: validateNewPassword(values.password, ''),
      confirmation: validatePasswordConfirmation(values.password, values.confirmation),
    };
    const missingLegal = !agreed;
    if (hasErrors(next) || missingLegal) {
      setErrors(next);
      setLegalError(missingLegal ? LEGAL_ERROR : undefined);
      focusFirstInvalid();
      return;
    }

    setOutcome({ status: 'working' });
    claimAddress({
      token,
      password: values.password,
      displayName: values.displayName.trim(),
      // The versions on this screen, which the box above was ticked for.
      legal: shownAccountVersions(),
    })
      .then(() => navigate('/', { replace: true }))
      .catch(showFailure);
  };

  const working = outcome.status === 'working';

  return (
    <Layout title="פתיחת חשבון בכתובת שלכם">
      {outcome.status === 'missing' && <Alert tone="error">{MISSING_MESSAGE}</Alert>}
      {outcome.status === 'dead' && <Alert tone="error">{outcome.message}</Alert>}
      {formError !== undefined && <Alert tone="error">{formError}</Alert>}

      {(outcome.status === 'ready' || working) && (
        <>
          <p className="text-ink-muted">
            הקישור שקיבלתם באימייל פותח חשבון חדש על הכתובת שאליה הוא הגיע. בחרו שם וסיסמה. החשבון
            שלא אומת, שנרשם קודם על הכתובת הזו, יימחק.
          </p>
          <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
            <Input
              label="שם"
              name="displayName"
              autoComplete="name"
              value={values.displayName}
              onChange={update('displayName')}
              error={errors.displayName}
              readOnly={working}
              autoFocus
            />
            <Input
              label="סיסמה"
              type="password"
              name="password"
              autoComplete="new-password"
              hint={`לפחות ${PASSWORD_MIN_LENGTH} תווים`}
              value={values.password}
              onChange={update('password')}
              error={errors.password}
              readOnly={working}
            />
            <Input
              label="אימות סיסמה"
              type="password"
              name="confirmation"
              autoComplete="new-password"
              value={values.confirmation}
              onChange={update('confirmation')}
              error={errors.confirmation}
              readOnly={working}
            />
            <AccountDocumentsCheckbox
              documents={['terms', 'privacy']}
              name="legal"
              checked={agreed}
              onChange={(event) => {
                setAgreed(event.target.checked);
                setLegalError(undefined);
              }}
              error={legalError}
              locked={working}
            />
            <Button type="submit" loading={working} className="mt-1 w-full">
              פתיחת החשבון
            </Button>
          </form>
        </>
      )}

      {(outcome.status === 'dead' || outcome.status === 'missing') && (
        <Link
          to={outcome.status === 'dead' ? outcome.next.to : '/register'}
          className={buttonClassName('primary', 'w-full')}
        >
          {outcome.status === 'dead' ? outcome.next.label : 'להרשמה'}
        </Link>
      )}
    </Layout>
  );
};
