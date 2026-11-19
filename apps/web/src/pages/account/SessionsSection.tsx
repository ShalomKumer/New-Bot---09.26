import { DeviceMobileIcon } from '../../dna/icons/icons.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { SettingsCard } from '../../dna/ui/surfaces/SettingsCard.js';
import { ACTION, NOTE } from './accountStyles.js';
import { useSessionsSection, DONE_MESSAGE } from './useSessionsSection.js';
import { DeviceRow } from './DeviceRow.js';

/**
 * The devices signed in to the account, one by one, with a way to end any of them - and to end all the
 * others at once. Ending one is cheap to undo (that device signs in again), so neither asks to confirm.
 */
export const SessionsSection = () => {
  const {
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
    <SettingsCard title="מכשירים מחוברים" icon={<DeviceMobileIcon className="text-brand" />}>
      <p className="text-body text-muted">
        אלה המכשירים שמחוברים לחשבון. מכשיר שאינכם מזהים? אפשר לנתק אותו, או את כולם בבת אחת.
      </p>

      {shown.status === 'loading' && (
        <LoadingState
          // A refresh asks for the devices again; it must not reload the page and drop what is open in the other cards.
          onRefresh={() => {
            setDevices({ status: 'loading' });
            setAttempt((current) => current + 1);
          }}
        />
      )}

      {shown.status === 'failed' && (
        <>
          <Alert tone="error">{shown.message}</Alert>
          <TextButton
            onClick={() => {
              setDevices({ status: 'loading' });
              setAttempt((current) => current + 1);
            }}
            className="-ms-2.5 self-start"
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
            aria-label="המכשירים המחוברים"
            className="flex flex-col divide-y divide-line rounded-alert"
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
          {others.length === 0 && <p className={NOTE}>אין מכשירים אחרים מחוברים.</p>}
        </>
      )}

      {error !== undefined && <Alert tone="error">{error}</Alert>}
      {done && (
        <Alert tone="success" silent>
          {DONE_MESSAGE}.
        </Alert>
      )}

      <p className={NOTE}>ניתוק נכנס לתוקף מיד: מי שהיה במכשיר שנותק יצטרך להתחבר מחדש.</p>
      <Button
        variant="outline"
        loading={busy}
        onClick={handleSignOutOthers}
        className={`${ACTION} self-start`}
      >
        ניתוק מכל המכשירים האחרים
      </Button>
    </SettingsCard>
  );
};
