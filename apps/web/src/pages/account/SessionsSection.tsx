import { useEffect, useId, useRef, useState } from 'react';
import type { Device } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { TextButton } from '../../components/ui/TextButton.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { timeAgo } from '../../lib/relativeTime.js';
import { sectionClassName } from './sectionStyle.js';

const DONE_MESSAGE = 'כל המכשירים האחרים נותקו. הדפדפן הזה נשאר מחובר';
// The access token names its device, so ending it cuts the device off on its very next request.
const ENDED_MESSAGE = 'המכשיר נותק. הגישה שלו לחשבון נסגרה מיד';

/** What was last heard about the devices, and in which `sessionEpoch` - an answer from before the sign-ins changed is old. */
type Devices =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly message: string; readonly epoch: number }
  | { readonly status: 'ready'; readonly devices: readonly Device[]; readonly epoch: number };

/** "Chrome ב-Windows": what a person recognises. Either part may be unknown. */
const nameOf = (device: Device): string => {
  if (device.browser !== null && device.os !== null) return `${device.browser} ב-${device.os}`;
  return device.browser ?? device.os ?? 'מכשיר לא מזוהה';
};

interface DeviceRowProps {
  readonly device: Device;
  /** This one is being ended right now. */
  readonly ending: boolean;
  /** Something is in flight: a second press does nothing. */
  readonly locked: boolean;
  readonly onEnd: () => void;
}

const DeviceRow = ({ device, ending, locked, onEnd }: DeviceRowProps) => {
  const buttonId = useId();
  const nameId = useId();
  const detailId = useId();

  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <div className="flex min-w-0 flex-col">
        {/* The badge is one piece: on a narrow screen it moves to its own line whole, never split in two. */}
        <p id={nameId} className="flex flex-wrap items-center gap-x-2 font-medium">
          {nameOf(device)}
          {device.current && (
            <span className="rounded-full border border-line px-2 py-0.5 text-xs font-normal whitespace-nowrap text-ink-muted">
              המכשיר הזה
            </span>
          )}
        </p>
        {/* An IPv6 address is up to 39 characters with no place to break: without `overflow-wrap`, on a phone it
            runs out of the row and under the button. */}
        <p id={detailId} className="text-sm text-ink-muted [overflow-wrap:anywhere]">
          {device.ip !== null && (
            <>
              <bdi dir="ltr">{device.ip}</bdi>
              {' · '}
            </>
          )}
          {device.current ? (
            'מחובר עכשיו'
          ) : (
            <>
              פעילות אחרונה:{' '}
              <time dateTime={device.lastActiveAt}>{timeAgo(device.lastActiveAt)}</time>
            </>
          )}
        </p>
      </div>
      {!device.current && (
        // Two devices can have the same name: the button is named by the whole row (what it does, which
        // device, from where, since when), so a screen reader can tell them apart.
        <TextButton
          id={buttonId}
          tone="danger"
          aria-labelledby={`${buttonId} ${nameId} ${detailId}`}
          aria-disabled={locked ? true : undefined}
          onClick={onEnd}
        >
          {ending ? 'מנתק…' : 'ניתוק'}
        </TextButton>
      )}
    </li>
  );
};

/**
 * The devices signed in to the account, one by one, with a way to end any of them - and to end all the
 * others at once. Ending one is cheap to undo (that device signs in again), so neither asks to confirm.
 */
export const SessionsSection = () => {
  const { signOutOthers, listDevices, endDevice, sessionEpoch } = useAuth();
  const announce = useAnnounce();
  const headingId = useId();

  // The context hands out new functions whenever the user changes: the list must not be fetched again
  // because of that, only on the first render, on "try again", and after "sign out all others".
  const calls = useRef({ listDevices, endDevice });
  useEffect(() => {
    calls.current = { listDevices, endDevice };
  });

  const [devices, setDevices] = useState<Devices>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [endingId, setEndingId] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  // Asked again when the sign-ins change under it: a password changed above this card, two-factor turned on, "sign out
  // all others" - each ends every other sign-in and gives this browser a new one (and a new id).
  useEffect(() => {
    let cancelled = false;
    const epoch = sessionEpoch;
    calls.current
      .listDevices()
      .then((loaded) => {
        if (!cancelled) setDevices({ status: 'ready', devices: loaded, epoch });
      })
      .catch((failure: unknown) => {
        if (!cancelled) setDevices({ status: 'failed', message: describeError(failure), epoch });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, sessionEpoch]);

  // Until the answer to that second question arrives, nothing from before it is shown as it was: the other
  // devices are already gone (so no button for them), and an old failure is not the answer to the new question.
  const shown: Devices =
    devices.status === 'ready' && devices.epoch !== sessionEpoch
      ? { ...devices, devices: devices.devices.filter(({ current }) => current) }
      : devices.status === 'failed' && devices.epoch !== sessionEpoch
        ? { status: 'loading' }
        : devices;

  // Ending a device removes the button that had focus: hand it to the list, not to the top of the page.
  const list = useRef<HTMLUListElement>(null);
  const focusListNext = useRef(false);
  useEffect(() => {
    if (!focusListNext.current) return;
    focusListNext.current = false;
    list.current?.focus();
  }, [devices]);

  const handleEnd = async (device: Device) => {
    if (endingId !== undefined || busy) return;
    setEndingId(device.id);
    setError(undefined);
    setDone(false);
    try {
      await endDevice(device.id);
      focusListNext.current = true;
      setDevices((current) =>
        current.status === 'ready'
          ? { ...current, devices: current.devices.filter(({ id }) => id !== device.id) }
          : current,
      );
      announce(ENDED_MESSAGE);
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setEndingId(undefined);
    }
  };

  const handleSignOutOthers = async () => {
    if (busy || endingId !== undefined) return;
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

  const others = shown.status === 'ready' ? shown.devices.filter((device) => !device.current) : [];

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
