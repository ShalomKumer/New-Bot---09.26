import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { normalizeTwoFactorCode, validateSecondFactor } from '../../lib/validation/secondFactor.js';
import {
  validateNewPassword,
  validatePasswordConfirmation,
} from '../../lib/validation/password.js';
import { tokenOfHash } from './tokenOfHash.js';

type Field = 'password' | 'confirmation' | 'twoFactorCode';
type Errors = Partial<Record<Field, string | undefined>>;
/** `dead`: the link is missing, wrong, expired or used - nothing here can work any more. */
type Stage = 'form' | 'done' | 'dead';
export interface NewPasswordFlowProps {
  readonly title: string;
  /** A paragraph above the form: what the person is about to do. */
  readonly intro?: string;
  /** A real consequence of the act, in a note of its own with an icon (docs/design/auth.md, rule 4). */
  readonly consequence?: string;
  readonly submitLabel: string;
  /** Sets the password with the emailed token. Resolves when every session of the account has ended. */
  readonly redeem: (token: string, password: string, twoFactorCode?: string) => Promise<void>;
  /** The API's code for a link that is wrong, expired or used: nothing on this page can work then. */
  readonly deadCode: string;
  readonly deadMessage: string;
  readonly deadAction: { readonly to: string; readonly label: string };
  readonly doneMessage: string;
  /** A page-specific sentence for an error the shared messages do not word well enough. */
  readonly failureMessage?: (error: unknown) => string | undefined;
}

/**
 * The state of choosing a new password from an emailed link: the token taken out of the address
 * bar, the form and its checks, the second factor when the API asks for it, and the outcome.
 */
export const useNewPasswordFlow = ({
  title,
  intro,
  consequence,
  submitLabel,
  redeem,
  deadCode,
  deadMessage,
  deadAction,
  doneMessage,
  failureMessage,
}: NewPasswordFlowProps) => {
  const { user, forgetSession } = useAuth();
  const announce = useAnnounce();
  const location = useLocation();
  const navigate = useNavigate();

  // Captured once, then taken out of the address bar and the history entry.
  const [token] = useState(() => tokenOfHash(location.hash));
  const cleared = useRef(false);
  const [stage, setStage] = useState<Stage>(token === null ? 'dead' : 'form');
  const firstStage = useRef(stage);

  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  // The page cannot know whether the account has two-factor on; the API says so (and the link is
  // not spent), and the field appears.
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  /** What the page tells the person that is no error: the account asks for its two-factor code (the person did nothing wrong). */
  const [info, setInfo] = useState<string | undefined>(undefined);
  /** How many times something went wrong: Or plays its sink again for each. */
  const [failures, setFailures] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  useEffect(() => {
    if (token === null || cleared.current) return;
    cleared.current = true;
    navigate(location.pathname, { replace: true });
  }, [token, navigate, location.pathname]);

  // The form is replaced by the outcome: hand the focus to the page, not to nowhere. (Not on load.)
  useEffect(() => {
    if (stage !== firstStage.current) focusPageHeading();
  }, [stage]);

  const changeBackup = (next: boolean) => {
    setBackup(next);
    setTwoFactorCode('');
    setErrors((current) => ({ ...current, twoFactorCode: undefined }));
  };

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    if (field === 'password') setPassword(value);
    else if (field === 'twoFactorCode') setTwoFactorCode(value);
    else setConfirmation(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'TWO_FACTOR_CODE_REQUIRED') {
      // Not a failure of the person's: the account has two-factor on, and the page asks for the code.
      setNeedsCode(true);
      setInfo(describeError(error));
      return;
    }
    setFailures((count) => count + 1);
    if (
      (error instanceof ApiError && error.code === deadCode) ||
      invalidFieldsOf(error).has('token')
    ) {
      setStage('dead');
      return;
    }
    if (error instanceof ApiError && error.code === 'INVALID_TWO_FACTOR_CODE') {
      setNeedsCode(true);
      setErrors({ twoFactorCode: describeError(error) });
      focusFirstInvalid();
      return;
    }
    if (invalidFieldsOf(error).has('password')) {
      // The only rule the page cannot check itself: it does not know the account's address.
      setErrors({ password: 'הסיסמה אינה עומדת בדרישות. אסור שתכיל את כתובת האימייל של החשבון' });
      focusFirstInvalid();
      return;
    }
    setFormError(failureMessage?.(error) ?? describeError(error));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || token === null) return;
    setFormError(undefined);
    setInfo(undefined);

    const next: Errors = {
      password: validateNewPassword(password, ''),
      confirmation: validatePasswordConfirmation(password, confirmation),
      ...(needsCode ? { twoFactorCode: validateSecondFactor(twoFactorCode, backup) } : {}),
    };
    if (Object.values(next).some((message) => message !== undefined)) {
      setErrors(next);
      setFailures((count) => count + 1);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      if (needsCode) {
        await redeem(token, password, normalizeTwoFactorCode(twoFactorCode));
      } else {
        await redeem(token, password);
      }
      // The API ended every session and cleared this browser's cookies in the same answer: do not keep
      // showing a signed-in user. Nothing to ask the API again.
      if (user !== null) forgetSession({ keepPage: true });
      setStage('done');
      announce(doneMessage);
    } catch (error) {
      showFailure(error);
    } finally {
      setSubmitting(false);
    }
  };

  return {
    title,
    intro,
    consequence,
    submitLabel,
    deadMessage,
    deadAction,
    doneMessage,
    stage,
    password,
    confirmation,
    twoFactorCode,
    backup,
    needsCode,
    errors,
    formError,
    info,
    failures,
    submitting,
    formRef,
    changeBackup,
    update,
    handleSubmit,
  };
};
