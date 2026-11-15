import { Link } from 'react-router';
import { AccountDocumentsCheckbox } from '../../dna/form/AccountDocumentsCheckbox.js';
import { AlertCircleIcon } from '../../dna/icons/icons.js';
import { SignInPage } from '../../dna/shell/SignInPage.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { PASSWORD_MIN_LENGTH } from '../../lib/validation/password.js';
import { MISSING_MESSAGE } from './claimForm.js';
import { useClaimAddressPage } from './useClaimAddressPage.js';

/**
 * The page the "open an account on this address" link opens. The address it belongs to is not shown (the
 * link holds none): it is the one the mail came to. The name and the password are chosen HERE - nothing typed
 * on the registration that asked for the link is used, because that may have been someone else. Open to
 * everyone, like the reset page. In the new look (docs/design/auth.md, page 5): the deletion of the unverified
 * account stands in a note of its own with an icon (rule 4), the endings are one alert and one orange button
 * (rule 7), and Or is sad for a dead link, a refused field or an error.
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
    failures,
    update,
    submit,
    working,
  } = useClaimAddressPage();

  const failed =
    outcome.status === 'dead' ||
    outcome.status === 'missing' ||
    formError !== undefined ||
    legalError !== undefined ||
    Object.values(errors).some((message) => message !== undefined);

  return (
    <SignInPage title="פתיחת חשבון בכתובת שלכם" mood={failed ? 'sad' : 'calm'} pulse={failures}>
      {outcome.status === 'missing' && <Alert tone="error">{MISSING_MESSAGE}</Alert>}
      {outcome.status === 'dead' && <Alert tone="error">{outcome.message}</Alert>}
      {formError !== undefined && <Alert tone="error">{formError}</Alert>}

      {(outcome.status === 'ready' || working) && (
        <>
          <p>הקישור שקיבלתם באימייל פותח חשבון חדש על הכתובת שאליה הוא הגיע. בחרו שם וסיסמה.</p>
          <Alert tone="info" icon={AlertCircleIcon} silent>
            החשבון שלא אומת, שנרשם קודם על הכתובת הזו, יימחק.
          </Alert>
          <form
            ref={formRef}
            noValidate
            onSubmit={submit}
            className="flex flex-col gap-(--sp-field)"
          >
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
    </SignInPage>
  );
};
