import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert.js';
import { Button, buttonClassName } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { Layout } from '../../components/layout/Layout.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { PASSWORD_MIN_LENGTH } from '../../lib/validation/password.js';
import { useAddPasswordPage, DONE_MESSAGE } from './useAddPasswordPage.js';

/**
 * Where a Google-only account chooses its first password: right after it registers (`from=register`)
 * and from the "סיסמה" card of the account page (`from=account`, after a second round trip to
 * Google). The page cannot see the proof the API wants (an httpOnly cookie): it just tries, and the
 * API's `REAUTH_REQUIRED` sends the person through Google again.
 */
export const AddPasswordPage = () => {
  const state = useAddPasswordPage();
  if (state === null) return null;
  const {
    user,
    googleAddPasswordUrl,
    fromRegistration,
    stage,
    setStage,
    reauthMessage,
    reauthQuiet,
    loadError,
    setAttempt,
    password,
    confirmation,
    errors,
    formError,
    submitting,
    formRef,
    update,
    handleSubmit,
  } = state;

  const skip = (
    <Link
      to={fromRegistration ? '/' : '/account'}
      className={buttonClassName('secondary', 'w-full')}
    >
      {fromRegistration ? 'אחר כך' : 'ביטול'}
    </Link>
  );

  return (
    <Layout title="הוספת סיסמה">
      {stage === 'loading' && <LoadingState />}

      {stage === 'failed' && (
        <>
          <Alert tone="error">{loadError}</Alert>
          <Button
            variant="secondary"
            onClick={() => {
              setStage('loading');
              setAttempt((current) => current + 1);
            }}
            className="w-full"
          >
            נסו שוב
          </Button>
        </>
      )}

      {stage === 'has-password' && (
        <>
          <Alert tone="info">לחשבון הזה כבר יש סיסמה. אפשר לשנות אותה בעמוד החשבון.</Alert>
          <Link to="/account" className={buttonClassName('primary', 'w-full')}>
            לחשבון שלי
          </Link>
        </>
      )}

      {stage === 'reauth' && (
        <>
          <Alert tone={reauthQuiet ? 'info' : 'error'}>{reauthMessage}</Alert>
          <a href={googleAddPasswordUrl} className={buttonClassName('primary', 'w-full')}>
            אימות מחדש מול Google
          </a>
          {skip}
        </>
      )}

      {stage === 'done' && (
        <>
          <Alert tone="success" silent>
            {DONE_MESSAGE}.
          </Alert>
          <Link
            to={fromRegistration ? '/' : '/account'}
            className={buttonClassName('primary', 'w-full')}
          >
            {fromRegistration ? 'להמשך' : 'לחשבון שלי'}
          </Link>
        </>
      )}

      {stage === 'form' && (
        <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
          <p className="text-ink-muted">
            {fromRegistration ? 'נרשמתם עם Google. ' : ''}
            סיסמה מאפשרת להתחבר גם עם כתובת האימייל, בלי Google.
          </p>
          {formError !== undefined && <Alert tone="error">{formError}</Alert>}

          {/* So a password manager saves the new password for THIS account. Invisible and out of the
              tab order: the address is not something to edit here. */}
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={user.email}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
          />
          <Input
            label="סיסמה"
            type="password"
            name="password"
            autoComplete="new-password"
            hint={`לפחות ${PASSWORD_MIN_LENGTH} תווים`}
            value={password}
            onChange={update('password')}
            error={errors.password}
            readOnly={submitting}
            autoFocus
          />
          <Input
            label="אימות סיסמה"
            type="password"
            name="confirmation"
            autoComplete="new-password"
            value={confirmation}
            onChange={update('confirmation')}
            error={errors.confirmation}
            readOnly={submitting}
          />

          <div className="flex flex-col gap-3">
            <Button type="submit" loading={submitting} className="w-full">
              שמירת הסיסמה
            </Button>
            {skip}
          </div>
        </form>
      )}
    </Layout>
  );
};
