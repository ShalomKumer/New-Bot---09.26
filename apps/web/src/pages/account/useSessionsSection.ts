import { useEffect, useId, useRef, useState } from 'react';
import type { Device } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';

export const DONE_MESSAGE = 'כל המכשירים האחרים נותקו. הדפדפן הזה נשאר מחובר';
// The access token names its device, so ending it cuts the device off on its very next request.
const ENDED_MESSAGE = 'המכשיר נותק. הגישה שלו לחשבון נסגרה מיד';
/** What was last heard about the devices, and in which `sessionEpoch` - an answer from before the sign-ins changed is old. */
type Devices =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly message: string; readonly epoch: number }
  | { readonly status: 'ready'; readonly devices: readonly Device[]; readonly epoch: number };

/**
 * The devices signed in to the account: the list and its loading, ending one, and ending all the
 * others, with what to say after each.
 */
export const useSessionsSection = () => {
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

  return {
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
  };
};
