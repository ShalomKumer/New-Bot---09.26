import { Link } from 'react-router';
import { GoogleButton } from '../../dna/auth/GoogleButton.js';
import { OrDivider } from '../../dna/auth/OrDivider.js';
import { AccountDocumentsCheckbox } from '../../dna/form/AccountDocumentsCheckbox.js';
import { BotCheckBox } from '../../dna/form/BotCheckBox.js';
import { EmailInput } from '../../dna/form/EmailInput.js';
import { EmailOption } from '../../dna/form/EmailOption.js';
import { SignInPage } from '../../dna/shell/SignInPage.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { inlineLinkClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { PASSWORD_MIN_LENGTH } from '../../lib/validation/password.js';
import { useRegisterPage } from './useRegisterPage.js';

export { ADDRESS_CLAIM_COOLDOWN_SECONDS } from './useRegisterPage.js';

/**
 * The registration page (docs/design/auth.md): Continue with Google, then "המשך עם אימייל", which opens a form for a name, an address
 * and a password - or, for a held address, the notice that a link was sent. Or hops when the form opens, smiles when the link is
 * sent, and is sad for as long as an error is shown.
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
    failures,
    opened,
    formOpened,
    formRef,
    botCheck,
    update,
    handleSubmit,
    send,
  } = useRegisterPage();

  const failed =
    formError !== null ||
    legalError !== undefined ||
    Object.values(errors).some((message) => message !== undefined);
  const mood = failed ? 'sad' : claimSentTo !== undefined ? 'happy' : 'calm';

  return (
    <SignInPage title="הרשמה" mood={mood} pulse={failures} hop={opened}>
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
          <p className="text-small text-muted">
            אם הכתובת שלכם: פתחו את הקישור, בחרו שם וסיסמה, ונפתח לכם חשבון חדש עליה. החשבון שלא
            אומת יימחק. הקישור תקף לשעה אחת ועובד פעם אחת. לא הגיע? בדקו בתיקיית הספאם, או בקשו
            קישור חדש.
          </p>
          <BotCheckBox control={botCheck} />
          <Button
            variant="outline"
            onClick={() => void send()}
            loading={submitting}
            disabled={counting}
            className="w-full"
          >
            {counting ? `אפשר לבקש שוב בעוד ${remaining} שניות` : 'שליחת קישור חדש'}
          </Button>
          <div className="flex justify-center">
            <TextButton
              aria-disabled={submitting || undefined}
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
          <GoogleButton />
          <OrDivider />

          <EmailOption defaultOpen={backToForm} onOpen={formOpened}>
            <form
              ref={formRef}
              noValidate
              onSubmit={handleSubmit}
              className="flex flex-col gap-(--sp-field)"
            >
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

              <BotCheckBox control={botCheck} />

              <Button type="submit" loading={submitting} className="mt-1 w-full">
                הרשמה
              </Button>
            </form>
          </EmailOption>
        </>
      )}

      <p className="text-center text-small text-muted">
        כבר יש לך חשבון?{' '}
        <Link to="/login" className={inlineLinkClassName}>
          להתחברות
        </Link>
      </p>
    </SignInPage>
  );
};
