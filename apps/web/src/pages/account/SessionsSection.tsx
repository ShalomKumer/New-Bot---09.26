import { useEffect, useId, useRef, useState } from 'react';
import type { Device } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { LoadingState } from '../../components/LoadingState.js';
import { TextButton } from '../../components/TextButton.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { timeAgo } from '../../lib/relativeTime.js';
import { sectionClassName } from './sectionStyle.js';

const DONE_MESSAGE = 'כל המכשירים האחרים נותקו. הדפדפן הזה נשאר מחובר';
const ENDED_MESSAGE = 'המכשיר נותק';

type Devices =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly message: string }
  | { readonly status: 'ready'; readonly devices: readonly Device[] };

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
  const { signOutOthers, listDevices, endDevice } = useAuth();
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

  useEffect(() => {
    let cancelled = false;
    calls.current
      .listDevices()
      .then((loaded) => {
        if (!cancelled) setDevices({ status: 'ready', devices: loaded });
      })
      .catch((failure: unknown) => {
        if (!cancelled) setDevices({ status: 'failed', message: describeError(failure) });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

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
          ? { status: 'ready', devices: current.devices.filter(({ id }) => id !== device.id) }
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
      // Every other sign-in is gone: take them off the screen now, not when the answer arrives. This browser
      // got a new sign-in (a new id), so the list is asked for again.
      setDevices((current) =>
        current.status === 'ready'
          ? { status: 'ready', devices: current.devices.filter(({ current: here }) => here) }
          : current,
      );
      setAttempt((current) => current + 1);
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setBusy(false);
    }
  };

  const others =
    devices.status === 'ready' ? devices.devices.filter((device) => !device.current) : [];

  return (
    <section aria-labelledby={headingId} className={sectionClassName}>
      <h2 id={headingId} className="text-lg font-semibold tracking-tight">
        מכשירים מחוברים
      </h2>
      <p className="text-ink-muted">
        אלה המכשירים שמחוברים לחשבון. מכשיר שאינכם מזהים? אפשר לנתק אותו, או את כולם בבת אחת.
      </p>

      {devices.status === 'loading' && <LoadingState />}

      {devices.status === 'failed' && (
        <>
          <Alert tone="error">{devices.message}</Alert>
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

      {devices.status === 'ready' && (
        <>
          <ul
            ref={list}
            tabIndex={-1}
            aria-labelledby={headingId}
            className="flex flex-col divide-y divide-line rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            {devices.devices.map((device) => (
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
        ניתוק מכשיר אחד נכנס לתוקף תוך עד 15 דקות. ניתוק מכל המכשירים האחרים מיידי.
      </p>
      <Button variant="secondary" loading={busy} onClick={handleSignOutOthers} className="w-full">
        ניתוק מכל המכשירים האחרים
      </Button>
    </section>
  );
};
