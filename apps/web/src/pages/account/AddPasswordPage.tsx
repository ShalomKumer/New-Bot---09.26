import { useEffect, useId } from 'react';
import { Link } from 'react-router';
import { accountPath } from '../../account/tabs.js';
import { PasswordRule } from '../../dna/form/PasswordRule.js';
import { CardPage } from '../../dna/shell/CardPage.js';
import { SignInPage } from '../../dna/shell/SignInPage.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { buttonClassName, textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { PASSWORD_MIN_LENGTH } from '../../lib/validation/password.js';
import { useAddPasswordPage, DONE_MESSAGE } from './useAddPasswordPage.js';

const TITLE = 'הוספת סיסמה';

/**
 * Where a Google-only account chooses its first password: right after it registers (`from=register`) and from the "סיסמה" card of the
 * account page (`from=account`, after a second round trip to Google). The page cannot see the proof the API wants (an httpOnly
 * cookie): it just tries, and the API's `REAUTH_REQUIRED` sends the person through Google again.
 *
 * In the new look (docs/design/account.md, round 4): the sign-in card with Or, who shuts their eyes at a password field, is happy when
 * the password is saved and sad for an error; the endings are one alert and one orange button, and the way out is a text link under
 * the main act. While it loads or cannot load, the card has no character.
 */
export const AddPasswordPage = () => {
  const state = useAddPasswordPage();
  const ruleId = useId();
  const stageNow = state?.stage;
  // The waiting card and the page's own card are two shells, so the heading the keyboard stood on goes when the answer comes: the new
  // heading takes the focus (iron rule A3). The form focuses its own first field, so it is left out.
  useEffect(() => {
    if (stageNow === 'has-password' || stageNow === 'reauth' || stageNow === 'done') {
      focusPageHeading();
    }
  }, [stageNow]);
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

  const retry = () => {
    setStage('loading');
    setAttempt((current) => current + 1);
  };

  if (stage === 'loading') {
    return (
      <CardPage title={TITLE}>
        <LoadingState onRefresh={retry} />
      </CardPage>
    );
  }

  if (stage === 'failed') {
    return (
      <CardPage title={TITLE}>
        <Alert tone="error">{loadError}</Alert>
        <Button onClick={retry} className="w-full">
          נסו שוב
        </Button>
      </CardPage>
    );
  }

  const back = fromRegistration ? '/' : accountPath();
  // A text link under the main act: the way out, not a second button (rule 6 of docs/design/account.md).
  const skip = (
    <Link to={back} className={textActionClassName('link', 'self-center')}>
      {fromRegistration ? 'אחר כך' : 'ביטול'}
    </Link>
  );

  const failed =
    formError !== undefined ||
    Object.values(errors).some((message) => message !== undefined) ||
    (stage === 'reauth' && !reauthQuiet);
  const mood = stage === 'done' ? 'cheer' : failed ? 'sad' : 'calm';

  return (
    <SignInPage title={TITLE} mood={mood}>
      {stage === 'has-password' && (
        <>
          <Alert tone="info">לחשבון הזה כבר יש סיסמה. אפשר לשנות אותה בעמוד החשבון.</Alert>
          <Link to={accountPath()} className={buttonClassName('primary', 'w-full')}>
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
          <Link to={back} className={buttonClassName('primary', 'w-full')}>
            {fromRegistration ? 'להמשך' : 'לחשבון שלי'}
          </Link>
        </>
      )}

      {stage === 'form' && (
        <form
          ref={formRef}
          noValidate
          onSubmit={handleSubmit}
          className="flex flex-col gap-(--sp-field)"
        >
          <p>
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
          <div className="flex flex-col gap-(--sp-label)">
            <Input
              label="סיסמה"
              type="password"
              name="password"
              autoComplete="new-password"
              aria-describedby={ruleId}
              value={password}
              onChange={update('password')}
              error={errors.password}
              readOnly={submitting}
              autoFocus
            />
            <PasswordRule id={ruleId} met={password.length >= PASSWORD_MIN_LENGTH}>
              {`לפחות ${PASSWORD_MIN_LENGTH} תווים`}
            </PasswordRule>
          </div>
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

          <div className="mt-1 flex flex-col gap-3">
            <Button type="submit" loading={submitting} className="w-full">
              שמירת הסיסמה
            </Button>
            {skip}
          </div>
        </form>
      )}
    </SignInPage>
  );
};
