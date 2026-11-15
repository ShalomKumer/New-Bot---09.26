import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { shownAccountVersions } from '../../legal/documents.js';
import { tokenOfHash } from './tokenOfHash.js';
import {
  validateNewPassword,
  validatePasswordConfirmation,
} from '../../lib/validation/password.js';
import { validateDisplayName } from '../../lib/validation/displayName.js';
import {
  EMPTY,
  LEGAL_ERROR,
  OUTDATED_MESSAGE,
  hasErrors,
  type Field,
  type Values,
  type Errors,
  type Outcome,
} from './claimForm.js';

/**
 * The state of opening an account on a claimed address: the token taken out of the address bar,
 * the form and its checks, the request, and what each answer of the API means for the page.
 */
export const useClaimAddressPage = () => {
  const { claimAddress } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  /** How many times something went wrong: Or plays its sink again for each. */
  const [failures, setFailures] = useState(0);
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
    setFailures((count) => count + 1);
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
      setFailures((count) => count + 1);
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

  return {
    formRef,
    outcome,
    values,
    errors,
    agreed,
    setAgreed,
    legalError,
    setLegalError,
    formError,
    failures,
    update,
    submit,
    working,
  };
};
