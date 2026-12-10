import {
  BACKUP_KEY_PREFIX,
  BACKUP_LOCAL_HOUR,
  BACKUP_LOCAL_MINUTE,
  BACKUP_TIME_ZONE,
} from '../backup.constants.js';

const zoneClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: BACKUP_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

interface WallClock {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

/** What the wall clock of Israel shows at an instant. */
const wallClockAt = (at: Date): WallClock => {
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(zoneClock.formatToParts(at).find((p) => p.type === type)?.value ?? 'NaN');
  return {
    year: part('year'),
    month: part('month'),
    day: part('day'),
    hour: part('hour'),
    minute: part('minute'),
    second: part('second'),
  };
};

/** How far the clock of Israel is ahead of UTC at an instant, in milliseconds (2 or 3 hours, by the season). */
const offsetAt = (at: Date): number => {
  const w = wallClockAt(at);
  const wall = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return wall - Math.floor(at.getTime() / 1000) * 1000;
};

/**
 * The instant at which the wall clock of Israel shows this date and time. Two steps, because the offset is the one of the answer and not of
 * the guess; 03:30 is never in the hour that is skipped or repeated when the clocks change (that hour is between 01:00 and 03:00), so there
 * is always exactly one such instant.
 */
const instantOfWallClock = (
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date => {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const first = wall - offsetAt(new Date(wall));
  return new Date(wall - offsetAt(new Date(first)));
};

/** The latest 03:30 Israel time that is not after `now`: the moment the copy of the day was due. */
export const latestSlotAtOrBefore = (now: Date): Date => {
  const w = wallClockAt(now);
  const today = instantOfWallClock(w.year, w.month, w.day, BACKUP_LOCAL_HOUR, BACKUP_LOCAL_MINUTE);
  if (today.getTime() <= now.getTime()) return today;
  const yesterday = new Date(Date.UTC(w.year, w.month - 1, w.day - 1));
  return instantOfWallClock(
    yesterday.getUTCFullYear(),
    yesterday.getUTCMonth() + 1,
    yesterday.getUTCDate(),
    BACKUP_LOCAL_HOUR,
    BACKUP_LOCAL_MINUTE,
  );
};

/**
 * Whether a copy is due: none was made since the latest 03:30. So a server that was down at 03:30 makes the copy as soon as it is back, one
 * that is up makes it at 03:30, and one copy is made per day however many times this is asked.
 */
export const isCopyDue = ({
  now,
  lastCopyAt,
}: {
  readonly now: Date;
  readonly lastCopyAt: Date | null;
}): boolean => lastCopyAt === null || lastCopyAt.getTime() < latestSlotAtOrBefore(now).getTime();

/** The name of the copy made at `at` in the bucket: its own moment in it, so no copy ever overwrites another. */
export const copyKeyFor = (at: Date): string => {
  const iso = at.toISOString();
  const compact = iso.replace(/[-:]|\.\d{3}/g, '');
  return `${BACKUP_KEY_PREFIX}/${iso.slice(0, 4)}/${iso.slice(5, 7)}/skm-${compact}.jsonl.gz.age`;
};
