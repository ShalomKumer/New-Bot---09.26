import { useId } from 'react';
import type { Device } from '../../api/authClient.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { timeAgo } from '../../lib/relativeTime.js';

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

/** One signed-in device: what it is, where from, since when, and the button that ends it. */
export const DeviceRow = ({ device, ending, locked, onEnd }: DeviceRowProps) => {
  const buttonId = useId();
  const nameId = useId();
  const detailId = useId();

  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <div className="flex min-w-0 flex-col">
        {/* The badge is one piece: on a narrow screen it moves to its own line whole, never split in two. */}
        <p id={nameId} className="flex flex-wrap items-center gap-x-2 text-body font-semibold">
          {nameOf(device)}
          {device.current && (
            <span className="rounded-full border border-line px-2 py-0.5 text-caption font-normal whitespace-nowrap text-muted">
              המכשיר הזה
            </span>
          )}
        </p>
        {/* An IPv6 address is up to 39 characters with no place to break: without `overflow-wrap`, on a phone it
            runs out of the row and under the button. */}
        <p id={detailId} className="text-small text-muted [overflow-wrap:anywhere]">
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
