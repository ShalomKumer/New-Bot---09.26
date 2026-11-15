import { Navigate, useLocation } from 'react-router';
import { AccountDocumentsCheckbox } from '../../dna/form/AccountDocumentsCheckbox.js';
import { CardPage } from '../../dna/shell/CardPage.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { returnPathOf } from '../../lib/returnPath.js';
import { AcceptVersionsLine } from './AcceptVersionsLine.js';
import { DeclineNote } from './DeclineNote.js';
import { useAcceptLegalPage } from './useAcceptLegalPage.js';

/**
 * The one screen a signed-in account with something still to accept can reach: a new account made with Google (it has no form where
 * the box could have been), or any account after a document moved on. The API keeps the product closed until it is done; this only
 * collects the answer. Nothing pending means nothing to do here, so the person goes on to where they were headed. In the new look
 * (docs/design/legal.md, round 3): the card of the sign-in pages without the character, one box, the date of each text, one orange
 * button, and a note for whoever does not agree.
 */
export const AcceptLegalPage = () => {
  const { user, formRef, agreed, error, formError, submitting, handleTick, handleSubmit } =
    useAcceptLegalPage();
  const location = useLocation();

  // Accepting makes `user.legalPending` empty, and this redirect is what carries the person on.
  if (user === null || user.legalPending.length === 0) {
    return <Navigate to={returnPathOf(location.state) ?? '/'} replace />;
  }

  return (
    <CardPage title="אישור תנאי השימוש">
      <p className="text-muted">
        כדי להמשיך להשתמש באתר צריך לקרוא ולאשר את המסמכים הבאים. הם נפתחים בלשונית חדשה.
      </p>

      {formError !== null && <Alert tone="error">{formError}</Alert>}

      <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        <AccountDocumentsCheckbox
          documents={user.legalPending}
          checked={agreed}
          onChange={(event) => handleTick(event.target.checked)}
          error={error}
          locked={submitting}
        />
        <AcceptVersionsLine documents={user.legalPending} />
        <Button type="submit" loading={submitting} className="w-full">
          אישור והמשך
        </Button>
      </form>

      <DeclineNote />
    </CardPage>
  );
};
