import { Types } from 'mongoose';

/**
 * Where the next page starts: a moment in milliseconds, `_`, and the id of the last row of the page (the same form as the security log's).
 * A list that is read newest first by a moment and then by `_id` pages by it: two rows can share a moment, so the id breaks the tie and no
 * row is read twice or missed.
 */
export const TIME_ID_CURSOR_PATTERN = /^(\d{1,15})_([0-9a-f]{24})$/;

/** The place a page starts after: a moment and an id, which together are unique. */
export interface TimeIdPlace {
  readonly at: Date;
  readonly id: Types.ObjectId;
}

/** Writes the cursor that points just after a row. */
export const cursorAfter = (row: { readonly at: Date; readonly id: Types.ObjectId }): string =>
  `${String(row.at.getTime())}_${row.id.toHexString()}`;

/** Reads a cursor the query schema already matched against the pattern; anything else is `null`. */
export const placeOfCursor = (cursor: string): TimeIdPlace | null => {
  const match = TIME_ID_CURSOR_PATTERN.exec(cursor);
  if (match === null) return null;
  const [, millis = '', id = ''] = match;
  const at = new Date(Number(millis));
  if (Number.isNaN(at.getTime())) return null;
  return { at, id: new Types.ObjectId(id) };
};
