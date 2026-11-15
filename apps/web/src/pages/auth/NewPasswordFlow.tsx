import { useId } from 'react';
import { Link } from 'react-router';
import { AlertCircleIcon, ShieldIcon } from '../../dna/icons/icons.js';
import { TwoFactorCodeInput } from '../../dna/form/TwoFactorCodeInput.js';
import { PasswordRule } from '../../dna/form/PasswordRule.js';
import { SignInPage } from '../../dna/shell/SignInPage.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { PASSWORD_MIN_LENGTH } from '../../lib/validation/password.js';
import { useNewPasswordFlow, type NewPasswordFlowProps } from './useNewPasswordFlow.js';

/**
 * The page an emailed link opens to choose a new password: the reset link, and the "this was not me"
 * link of an email change. It is NOT behind a sign-in (whoever lost the account cannot sign in) and
 * not behind the guest guard either: someone who is signed in elsewhere in this browser must still be
 * able to use the link. In the new look (docs/design/auth.md, pages 4 and 6): the length rule ticks as
 * it is met, a consequence has a note of its own, the account's request for its code is information
 * (a shield) and not an error, the endings are one alert and one orange button, and Or cheers when
 * the password is changed and is sad for a dead link or an error.
 */
export const NewPasswordFlow = (props: NewPasswordFlowProps) => {
  const {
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
  } = useNewPasswordFlow(props);
  const ruleId = useId();

  const failed =
    stage === 'dead' ||
    formError !== undefined ||
    Object.values(errors).some((message) => message !== undefined);
  const mood = stage === 'done' ? 'cheer' : failed ? 'sad' : 'calm';

  return (
    <SignInPage title={title} mood={mood} pulse={failures}>
      {stage === 'dead' && (
        <>
          <Alert tone="error">{deadMessage}</Alert>
          <Link to={deadAction.to} className={buttonClassName('primary', 'w-full')}>
            {deadAction.label}
          </Link>
        </>
      )}

      {stage === 'done' && (
        <>
          <Alert tone="success" silent>
            {doneMessage}.
          </Alert>
          <Link to="/login" className={buttonClassName('primary', 'w-full')}>
            להתחברות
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
          {formError !== undefined && <Alert tone="error">{formError}</Alert>}
          {info !== undefined && (
            <Alert tone="info" icon={ShieldIcon}>
              {info}
            </Alert>
          )}
          {intro !== undefined && <p>{intro}</p>}
          {consequence !== undefined && (
            <Alert tone="info" icon={AlertCircleIcon} silent>
              {consequence}
            </Alert>
          )}

          <div className="flex flex-col gap-(--sp-label)">
            <Input
              label="סיסמה חדשה"
              type="password"
              name="password"
              autoComplete="new-password"
              aria-describedby={ruleId}
              value={password}
              onChange={update('password')}
              error={errors.password}
              readOnly={submitting}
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
          {needsCode && (
            <TwoFactorCodeInput
              value={twoFactorCode}
              onChange={update('twoFactorCode')}
              error={errors.twoFactorCode}
              hint="הקוד שמוצג עכשיו באפליקציית האימות"
              readOnly={submitting}
              autoFocus
              backup={backup}
              onBackupChange={changeBackup}
            />
          )}

          <Button type="submit" loading={submitting} className="mt-1 w-full">
            {submitLabel}
          </Button>
        </form>
      )}
    </SignInPage>
  );
};
