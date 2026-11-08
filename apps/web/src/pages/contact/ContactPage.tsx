import { useEffect, useId, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link } from 'react-router';
import { CONTACT_TOPICS, CONTACT_VISITOR_MESSAGE_DAYS, type ContactTopic } from '@app/shared';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { ApiError } from '../../api/http.js';
import { describeError, SECRET_IN_MESSAGE } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { buttonClassName, Button } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { Layout } from '../../components/layout/Layout.js';
import { LegalLink } from '../../components/layout/LegalLink.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { Select } from '../../components/ui/Select.js';
import { Textarea } from '../../components/ui/Textarea.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useContactClient } from '../../contexts/ContactClientContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { CONTACT_TOPIC_LABELS } from '../../lib/contactTopics.js';
import { validateEmail } from '../../lib/validation/email.js';
import { isTopic, validateMessage, validateTopic } from './validation.js';

/** The limit per IP and the limit per account both answer 429, so the words do not say which, nor for how long. */
const TOO_MANY = 'נשלחו יותר מדי פניות בזמן קצר. אפשר לנסות שוב מאוחר יותר';

interface Errors {
  readonly email?: string | undefined;
  readonly topic?: string | undefined;
  readonly message?: string | undefined;
}

/**
 * Writing to the operator - open to everyone, because the people who most need to write cannot sign in. A
 * signed-in account sends no address (the answer goes to the one on the account); a visitor types one, and the
 * page says plainly that nobody proved it is theirs.
 */
export const ContactPage = () => {
  const { user, loading } = useAuth();
  const client = useContactClient();
  const announce = useAnnounce();
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();
  const addressNoteId = useId();

  // The form is replaced by the confirmation: hand the focus to the page, not to nowhere.
  useEffect(() => {
    if (sent) focusPageHeading();
  }, [sent]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(undefined);

    const found: Errors = {
      ...(user === null ? { email: validateEmail(email) } : {}),
      topic: validateTopic(topic),
      message: validateMessage(message),
    };
    if (found.email !== undefined || found.topic !== undefined || found.message !== undefined) {
      setErrors(found);
      focusFirstInvalid();
      return;
    }
    if (!isTopic(topic)) return;

    setSubmitting(true);
    try {
      const text = message.trim();
      if (user === null) await client.sendAsVisitor({ email: email.trim(), topic, message: text });
      else await client.sendAsAccount({ topic, message: text });
      setSent(true);
      announce('הפנייה נשלחה');
    } catch (error) {
      const fields = invalidFieldsOf(error);
      if (fields.size > 0) {
        setErrors({
          ...(fields.has('email') ? { email: 'כתובת האימייל אינה תקינה' } : {}),
          ...(fields.has('topic') ? { topic: 'נא לבחור נושא' } : {}),
          ...(fields.has('message') ? { message: 'ההודעה אינה תקינה' } : {}),
        });
        focusFirstInvalid();
      } else if (error instanceof ApiError && error.code === 'CONTACT_LOOKS_LIKE_SECRET') {
        setErrors({ message: SECRET_IN_MESSAGE });
        focusFirstInvalid();
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError(TOO_MANY);
      } else {
        setFormError(describeError(error));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const clear = (field: keyof Errors) =>
    setErrors((current) => ({ ...current, [field]: undefined }));

  if (loading) {
    return (
      <Layout title="יצירת קשר">
        <LoadingState />
      </Layout>
    );
  }

  if (sent) {
    return (
      <Layout title="יצירת קשר">
        <Alert tone="success" silent>
          הפנייה נשלחה. תודה שכתבתם לנו.
        </Alert>
        <p className="text-ink">
          {user === null ? (
            <>
              אם נחזור אליכם, נעשה זאת לכתובת{' '}
              <strong dir="ltr" className="font-medium">
                {email.trim().toLowerCase()}
              </strong>
              .
            </>
          ) : (
            <>
              אם נחזור אליכם, נעשה זאת לכתובת של החשבון:{' '}
              <strong dir="ltr" className="font-medium">
                {user.email}
              </strong>
              .
            </>
          )}
        </p>
        <p className="text-sm text-ink-muted">
          אנחנו קוראים כל פנייה, אבל לא מתחייבים לזמן תשובה. אם העניין דחוף ונוגע לבוט שרץ, עצרו
          אותו בעצמכם, כמתואר בעמוד העזרה.
        </p>
        <Link to="/help" className={buttonClassName('secondary', 'w-full')}>
          לעמוד העזרה
        </Link>
      </Layout>
    );
  }

  return (
    <Layout title="יצירת קשר">
      <p className="text-ink">
        כתבו לנו על חשבון, בוט, חיבור לבורסה או פרטיות. אולי כבר יש תשובה ב
        <Link to="/help" className="font-medium text-accent underline-offset-4 hover:underline">
          עמוד העזרה
        </Link>
        .
      </p>

      <Alert tone="info" silent>
        אל תכתבו כאן סיסמה, קוד אימות או מפתח API. אנחנו לא צריכים אותם לעולם.
      </Alert>

      {formError !== undefined && <Alert tone="error">{formError}</Alert>}

      <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        {user === null ? (
          <div className="flex flex-col gap-2">
            <Input
              label="האימייל שלכם"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                setEmail(event.target.value);
                clear('email');
              }}
              error={errors.email}
              readOnly={submitting}
              aria-describedby={addressNoteId}
            />
            <p id={addressNoteId} className="text-sm text-ink-muted">
              נשיב לכתובת הזאת. אף אחד לא מאמת אותה כאן, ולכן לא נשנה דבר בחשבון על סמך פנייה שנשלחה
              בלי התחברות.
            </p>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">
            התשובה, אם תהיה, תישלח אל{' '}
            <strong dir="ltr" className="font-medium text-ink">
              {user.email}
            </strong>
            , כתובת החשבון.
            {!user.emailVerified && (
              <>
                {' '}
                הכתובת הזאת עוד לא אומתה. אם היא שגויה, אפשר לתקן אותה ב
                <Link
                  to="/verify-email"
                  className="font-medium text-accent underline-offset-4 hover:underline"
                >
                  עמוד אימות הכתובת
                </Link>
                , או להתנתק ולכתוב כאורח עם כתובת אחרת.
              </>
            )}
          </p>
        )}

        <Select
          label="נושא"
          name="topic"
          value={topic}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            setTopic(event.target.value);
            clear('topic');
          }}
          error={errors.topic}
        >
          <option value="">בחרו נושא</option>
          {CONTACT_TOPICS.map((value: ContactTopic) => (
            <option key={value} value={value}>
              {CONTACT_TOPIC_LABELS[value]}
            </option>
          ))}
        </Select>

        <Textarea
          label="ההודעה"
          name="message"
          rows={7}
          value={message}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
            setMessage(event.target.value);
            clear('message');
          }}
          error={errors.message}
          hint="עד 2,000 תווים"
          readOnly={submitting}
        />

        {/* What happens to the message, and where the whole story is (iron rules L1, L5). The days are the database's. */}
        <p className="text-sm text-ink-muted">
          {user === null ? (
            <>
              מה שתכתבו כאן, יחד עם הכתובת, נשמר כדי שנוכל לענות, ורק מפעיל האתר ומי שהוא הסמיך לטפל
              בפניות רואים אותו. פנייה שנשלחה בלי התחברות נמחקת אחרי {CONTACT_VISITOR_MESSAGE_DAYS}{' '}
              יום.{' '}
            </>
          ) : (
            <>
              מה שתכתבו כאן נשמר כדי שנוכל לענות, ורק מפעיל האתר ומי שהוא הסמיך לטפל בפניות רואים
              אותו. הוא נשמר כל עוד החשבון קיים, ונמחק יחד איתו.{' '}
            </>
          )}
          פרטים מלאים ב<LegalLink document="privacy">מדיניות הפרטיות</LegalLink>.
        </p>

        <Button type="submit" loading={submitting} className="w-full">
          שליחה
        </Button>
      </form>
    </Layout>
  );
};
