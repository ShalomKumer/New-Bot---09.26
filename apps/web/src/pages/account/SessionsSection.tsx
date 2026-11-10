import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { TextButton } from '../../components/ui/TextButton.js';
import { sectionClassName } from './sectionStyle.js';
import { useSessionsSection, DONE_MESSAGE } from './useSessionsSection.js';
import { DeviceRow } from './DeviceRow.js';

/**
 * The devices signed in to the account, one by one, with a way to end any of them - and to end all the
 * others at once. Ending one is cheap to undo (that device signs in again), so neither asks to confirm.
 */
export const SessionsSection = () => {
  const {
    headingId,
    setDevices,
    setAttempt,
    endingId,
    busy,
    done,
    error,
    shown,
    list,
    handleEnd,
    handleSignOutOthers,
    others,
  } = useSessionsSection();

  return (
    <section aria-labelledby={headingId} className={sectionClassName}>
      <h2 id={headingId} className="text-lg font-semibold tracking-tight">
        מכשירים מחוברים
      </h2>
      <p className="text-ink-muted">
        אלה המכשירים שמחוברים לחשבון. מכשיר שאינכם מזהים? אפשר לנתק אותו, או את כולם בבת אחת.
      </p>

      {shown.status === 'loading' && <LoadingState />}

      {shown.status === 'failed' && (
        <>
          <Alert tone="error">{shown.message}</Alert>
          <TextButton
            onClick={() => {
              setDevices({ status: 'loading' });
              setAttempt((current) => current + 1);
            }}
            className="-ms-3 self-start"
          >
            נסו שוב
          </TextButton>
        </>
      )}

      {shown.status === 'ready' && (
        <>
          <ul
            role="list"
            ref={list}
            tabIndex={-1}
            aria-labelledby={headingId}
            className="flex flex-col divide-y divide-line rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            {shown.devices.map((device) => (
              <DeviceRow
                key={device.id}
                device={device}
                ending={endingId === device.id}
                locked={endingId !== undefined || busy}
                onEnd={() => void handleEnd(device)}
              />
            ))}
          </ul>
          {others.length === 0 && (
            <p className="text-sm text-ink-muted">אין מכשירים אחרים מחוברים.</p>
          )}
        </>
      )}

      {error !== undefined && <Alert tone="error">{error}</Alert>}
      {done && (
        <Alert tone="success" silent>
          {DONE_MESSAGE}.
        </Alert>
      )}

      <p className="text-sm text-ink-muted">
        ניתוק נכנס לתוקף מיד: מי שהיה במכשיר שנותק יצטרך להתחבר מחדש.
      </p>
      <Button variant="secondary" loading={busy} onClick={handleSignOutOthers} className="w-full">
        ניתוק מכל המכשירים האחרים
      </Button>
    </section>
  );
};
