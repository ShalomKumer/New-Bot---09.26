import { useId, useState } from 'react';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { sectionClassName } from './sectionStyle.js';

const DONE_MESSAGE = 'כל המכשירים האחרים נותקו. הדפדפן הזה נשאר מחובר';

/** Ends every other session of the account. Cheap to undo - they sign in again - so no confirmation. */
export const SessionsSection = () => {
  const { signOutOthers } = useAuth();
  const announce = useAnnounce();
  const headingId = useId();

  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  const handleClick = async () => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    setDone(false);
    try {
      await signOutOthers();
      setDone(true);
      announce(DONE_MESSAGE);
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby={headingId} className={sectionClassName}>
      <h2 id={headingId} className="text-lg font-semibold tracking-tight">
        מכשירים מחוברים
      </h2>
      <p className="text-ink-muted">
        התחברתם ממחשב שאינו שלכם, או חושדים שמישהו אחר נכנס לחשבון? אפשר לנתק את כל המכשירים האחרים.
        הדפדפן הזה יישאר מחובר.
      </p>

      {error !== undefined && <Alert tone="error">{error}</Alert>}
      {done && (
        <Alert tone="success" silent>
          {DONE_MESSAGE}.
        </Alert>
      )}

      <Button variant="secondary" loading={busy} onClick={handleClick} className="w-full">
        ניתוק מכל המכשירים האחרים
      </Button>
    </section>
  );
};
