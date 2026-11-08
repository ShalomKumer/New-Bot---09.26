import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { AccountDocumentsCheckbox } from '../../components/form/LegalCheckboxes.js';
import { Layout } from '../../components/layout/Layout.js';
import { returnPathOf } from '../../components/auth/guards.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { shownAccountVersions } from '../../legal/documents.js';

/**
 * The one screen a signed-in account with something still to accept can reach: a new account made
 * with Google (it has no form where the box could have been), or any account after a document moved
 * on. The API keeps the product closed until it is done; this only collects the answer. Nothing
 * pending means nothing to do here, so the person goes on to where they were headed.
 */
export const AcceptLegalPage = () => {
  const { user, acceptLegal } = useAuth();
  const location = useLocation();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Accepting makes `user.legalPending` empty, and this redirect is what carries the person on.
  if (user === null || user.legalPending.length === 0) {
    return <Navigate to={returnPathOf(location.state) ?? '/'} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (!agreed) {
      setError('יש לאשר כדי להמשיך');
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      await acceptLegal(shownAccountVersions());
    } catch (failure) {
      setSubmitting(false);
      setFormError(describeError(failure));
    }
  };

  return (
    <Layout title="אישור תנאי השימוש">
      <p className="text-ink-muted">
        כדי להמשיך להשתמש באתר צריך לקרוא ולאשר את המסמכים הבאים. הם נפתחים בלשונית חדשה.
      </p>

      {formError !== null && <Alert tone="error">{formError}</Alert>}

      <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        <AccountDocumentsCheckbox
          documents={user.legalPending}
          checked={agreed}
          onChange={(event) => {
            setAgreed(event.target.checked);
            setError(undefined);
          }}
          error={error}
          locked={submitting}
        />
        <Button type="submit" loading={submitting} className="w-full">
          אישור והמשך
        </Button>
      </form>

      <p className="text-sm text-ink-muted">
        אם אתם לא מסכימים, אפשר להתנתק. בוטים שכבר פועלים אצלכם אפשר לעצור או למחוק בעמוד{' '}
        <Link to="/bots" className="font-medium text-accent underline underline-offset-4">
          בוטים
        </Link>
        .
      </p>
    </Layout>
  );
};
