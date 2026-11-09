import type { ChangeEvent } from 'react';
import { Link } from 'react-router';
import { CONTACT_TOPICS, CONTACT_VISITOR_MESSAGE_DAYS, type ContactTopic } from '@app/shared';
import { Alert } from '../../components/ui/Alert.js';
import { buttonClassName, Button } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { Layout } from '../../components/layout/Layout.js';
import { LegalLink } from '../../components/layout/LegalLink.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { Select } from '../../components/ui/Select.js';
import { Textarea } from '../../components/ui/Textarea.js';
import { CONTACT_TOPIC_LABELS } from '../../lib/contactTopics.js';
import { useContactPage } from './useContactPage.js';

/**
 * Writing to the operator - open to everyone, because the people who most need to write cannot sign in. A
 * signed-in account sends no address (the answer goes to the one on the account); a visitor types one, and the
 * page says plainly that nobody proved it is theirs.
 */
export const ContactPage = () => {
  const {
    user,
    loading,
    email,
    setEmail,
    topic,
    setTopic,
    message,
    setMessage,
    errors,
    formError,
    submitting,
    sent,
    formRef,
    addressNoteId,
    handleSubmit,
    clear,
  } = useContactPage();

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
