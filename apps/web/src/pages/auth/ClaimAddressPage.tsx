import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert.js';
import { Button, buttonClassName } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { Layout } from '../../components/layout/Layout.js';
import { AccountDocumentsCheckbox } from '../../components/form/LegalCheckboxes.js';
import { PASSWORD_MIN_LENGTH } from '../../lib/validation/password.js';
import { MISSING_MESSAGE } from './claimForm.js';
import { useClaimAddressPage } from './useClaimAddressPage.js';

/**
 * The page the "open an account on this address" link opens. The address it belongs to is not shown (the
 * link holds none): it is the one the mail came to. The name and the password are chosen HERE - nothing typed
 * on the registration that asked for the link is used, because that may have been someone else. Open to
 * everyone, like the reset page.
 */
export const ClaimAddressPage = () => {
  const {
    formRef,
    outcome,
    values,
    errors,
    agreed,
    setAgreed,
    legalError,
    setLegalError,
    formError,
    update,
    submit,
    working,
  } = useClaimAddressPage();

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
