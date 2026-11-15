import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { TwoFactorCodeInput } from '../../dna/form/TwoFactorCodeInput.js';
import { SignInPage } from '../../dna/shell/SignInPage.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { buttonClassName, inlineLinkClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { returnPathOf } from '../../lib/returnPath.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { normalizeTwoFactorCode, validateSecondFactor } from '../../lib/validation/secondFactor.js';

/**
 * The second step of signing in, for an account with two-factor on: the password (or Google) was
 * right, and a cookie from the API holds the challenge. Arriving here without one is harmless - the
 * code is simply refused and the person is sent back to the start. Or never looks at a code: it shuts
 * its eyes at the field (docs/design/auth.md, page 2), and is sad for a wrong code, a lock or an
 * expired sign-in.
 */
export const TwoFactorLoginPage = () => {
  const { verifyTwoFactor } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [expired, setExpired] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  /** How many times something went wrong: Or plays its sink again for each. */
  const [failures, setFailures] = useState(0);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    setCode(event.target.value);
    setError(undefined);
  };

  const changeBackup = (next: boolean) => {
    setBackup(next);
    setCode('');
    setError(undefined);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(undefined);

    const problem = validateSecondFactor(code, backup);
    if (problem !== undefined) {
      setError(problem);
      setFailures((count) => count + 1);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      const user = await verifyTwoFactor(normalizeTwoFactorCode(code));
      const fallback = user.emailVerified ? '/' : '/verify-email';
      navigate(returnPathOf(location.state) ?? fallback, { replace: true });
    } catch (failure) {
      setSubmitting(false);
      setFailures((count) => count + 1);
      if (failure instanceof ApiError && failure.code === 'SIGN_IN_EXPIRED') {
        setExpired(true);
        return;
      }
      if (failure instanceof ApiError && failure.code === 'INVALID_TWO_FACTOR_CODE') {
        setError(describeError(failure));
        focusFirstInvalid();
        return;
      }
      setFormError(describeError(failure));
    }
  };

  const failed = expired || error !== undefined || formError !== undefined;

  return (
    <SignInPage title="אימות דו-שלבי" mood={failed ? 'sad' : 'calm'} pulse={failures}>
      {expired ? (
        <>
          <Alert tone="error">ההתחברות פגה. יש להתחבר מחדש.</Alert>
          <Link to="/login" state={location.state} className={buttonClassName('primary', 'w-full')}>
            חזרה להתחברות
          </Link>
        </>
      ) : (
        <>
          <p className="text-muted">
            הזינו את הקוד בן 6 הספרות שמוצג עכשיו באפליקציית האימות. הוא מתחלף כל חצי דקה.
          </p>

          {formError !== undefined && <Alert tone="error">{formError}</Alert>}

          <form
            ref={formRef}
            noValidate
            onSubmit={handleSubmit}
            className="flex flex-col gap-(--sp-field)"
          >
            <TwoFactorCodeInput
              value={code}
              onChange={handleChange}
              error={error}
              readOnly={submitting}
              autoFocus
              backup={backup}
              onBackupChange={changeBackup}
            />
            <Button type="submit" loading={submitting} className="w-full">
              אימות
            </Button>
          </form>

          <p className="text-center text-small text-muted">
            <Link to="/login" state={location.state} className={inlineLinkClassName}>
              חזרה להתחברות
            </Link>
          </p>
        </>
      )}
    </SignInPage>
  );
};
