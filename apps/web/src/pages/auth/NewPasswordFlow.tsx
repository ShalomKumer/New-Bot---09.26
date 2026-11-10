import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert.js';
import { Button, buttonClassName } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { TwoFactorCodeInput } from '../../components/form/TwoFactorCodeInput.js';
import { Layout } from '../../components/layout/Layout.js';
import { PASSWORD_MIN_LENGTH } from '../../lib/validation/password.js';
import { useNewPasswordFlow, type NewPasswordFlowProps } from './useNewPasswordFlow.js';

/**
 * The page an emailed link opens to choose a new password: the reset link, and the "this was not me"
 * link of an email change. It is NOT behind a sign-in (whoever lost the account cannot sign in) and
 * not behind the guest guard either: someone who is signed in elsewhere in this browser must still be
 * able to use the link.
 */
export const NewPasswordFlow = (props: NewPasswordFlowProps) => {
  const {
    title,
    intro,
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
    submitting,
    formRef,
    changeBackup,
    update,
    handleSubmit,
  } = useNewPasswordFlow(props);

  return (
    <Layout title={title}>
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
        <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
          {formError !== undefined && <Alert tone="error">{formError}</Alert>}
          {intro !== undefined && <p className="text-ink">{intro}</p>}

          <Input
            label="סיסמה חדשה"
            type="password"
            name="password"
            autoComplete="new-password"
            hint={`לפחות ${PASSWORD_MIN_LENGTH} תווים`}
            value={password}
            onChange={update('password')}
            error={errors.password}
            readOnly={submitting}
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
    </Layout>
  );
};
