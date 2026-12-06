import { Types } from 'mongoose';

/** Where the next page starts: the moment of the last signal in milliseconds, `_`, and the id of that signal (the same form as the security log's). */
export const SIGNAL_CURSOR_PATTERN = /^(\d{1,15})_([0-9a-f]{24})$/;

/** The place a page starts after: a moment and an id, which together are unique (two signals can share a moment). */
export interface SignalCursorPlace {
  readonly receivedAt: Date;
  readonly id: Types.ObjectId;
}

/** Writes the cursor that points just after a signal. */
export const cursorAfter = (signal: {
  readonly receivedAt: Date;
  readonly _id: Types.ObjectId;
}): string => `${String(signal.receivedAt.getTime())}_${signal._id.toHexString()}`;

/** Reads a cursor the query schema already matched against the pattern; anything else is `null`. */
export const placeOfCursor = (cursor: string): SignalCursorPlace | null => {
  const match = SIGNAL_CURSOR_PATTERN.exec(cursor);
  if (match === null) return null;
  const [, millis = '', id = ''] = match;
  const receivedAt = new Date(Number(millis));
  if (Number.isNaN(receivedAt.getTime())) return null;
  return { receivedAt, id: new Types.ObjectId(id) };
};
