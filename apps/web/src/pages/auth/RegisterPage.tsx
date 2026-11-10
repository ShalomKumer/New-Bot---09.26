import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { EmailInput } from '../../components/form/EmailInput.js';
import { EmailOption } from '../../components/form/EmailOption.js';
import { GoogleSignInButton, OrDivider } from '../../components/auth/GoogleSignInButton.js';
import { Input } from '../../components/ui/Input.js';
import { AccountDocumentsCheckbox } from '../../components/form/LegalCheckboxes.js';
import { Layout } from '../../components/layout/Layout.js';
import { TextButton } from '../../components/ui/TextButton.js';
import { PASSWORD_MIN_LENGTH } from '../../lib/validation/password.js';
import { useRegisterPage } from './useRegisterPage.js';

export { ADDRESS_CLAIM_COOLDOWN_SECONDS } from './useRegisterPage.js';

/**
 * The registration page: a form for a name, an address and a password, or - for a held address -
 * the notice that a link was sent.
 */
export const RegisterPage = () => {
  const {
    values,
    setValues,
    errors,
    setErrors,
    agreed,
    setAgreed,
    legalError,
    setLegalError,
    formError,
    submitting,
    claimSentTo,
    setClaimSentTo,
    backToForm,
    setBackToForm,
    remaining,
    counting,
    formRef,
    update,
    handleSubmit,
    send,
  } = useRegisterPage();

  return (
    <Layout title="הרשמה">
      {formError !== null && <Alert tone="error">{formError}</Alert>}

      {claimSentTo !== undefined ? (
        <>
          <Alert tone="success" silent>
            הכתובת{' '}
            <strong dir="ltr" className="font-medium">
              {claimSentTo}
            </strong>{' '}
            כבר רשומה בחשבון שלא אומת, ולכן עוד לא פתחנו חשבון חדש. שלחנו אליה קישור.
          </Alert>
          <p className="text-sm text-ink-muted">
            אם הכתובת שלכם: פתחו את הקישור, בחרו שם וסיסמה, ונפתח לכם חשבון חדש עליה. החשבון שלא
            אומת יימחק. הקישור תקף לשעה אחת ועובד פעם אחת. לא הגיע? בדקו בתיקיית הספאם, או בקשו
            קישור חדש.
          </p>
          <Button
            variant="secondary"
            onClick={() => void send()}
            loading={submitting}
            disabled={counting}
            className="w-full"
          >
            {counting ? `אפשר לבקש שוב בעוד ${remaining} שניות` : 'שליחת קישור חדש'}
          </Button>
          <div className="flex justify-center">
            <TextButton
              disabled={submitting}
              onClick={() => {
                setBackToForm(true);
                setClaimSentTo(undefined);
              }}
            >
              זו לא הכתובת שלי? חזרה לטופס
            </TextButton>
          </div>
        </>
      ) : (
        <>
          <GoogleSignInButton />
          <OrDivider />

          <EmailOption defaultOpen={backToForm}>
            <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
              <Input
                label="שם"
                name="displayName"
                autoComplete="name"
                value={values.displayName}
                onChange={update('displayName')}
                error={errors.displayName}
                readOnly={submitting}
                autoFocus
              />
              <EmailInput
                label="אימייל"
                name="email"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                value={values.email}
                onChange={update('email')}
                onAcceptSuggestion={(address) => {
                  setValues((current) => ({ ...current, email: address }));
                  setErrors((current) => ({ ...current, email: undefined }));
                }}
                error={errors.email}
                readOnly={submitting}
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
                readOnly={submitting}
              />
              <Input
                label="אימות סיסמה"
                type="password"
                name="confirmation"
                autoComplete="new-password"
                value={values.confirmation}
                onChange={update('confirmation')}
                error={errors.confirmation}
                readOnly={submitting}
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
                locked={submitting}
              />

              <Button
                type="submit"
                variant="secondary"
                loading={submitting}
                className="mt-1 w-full"
              >
                הרשמה
              </Button>
            </form>
          </EmailOption>
        </>
      )}

      <p className="text-center text-sm text-ink-muted">
        כבר יש לך חשבון?{' '}
        <Link to="/login" className="font-medium text-accent underline-offset-4 hover:underline">
          להתחברות
        </Link>
      </p>
    </Layout>
  );
};
