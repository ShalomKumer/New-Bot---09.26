import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { TIME_ID_CURSOR_PATTERN, cursorAfter, placeOfCursor } from './time-id-cursor.js';

const ID = '65a1b2c3d4e5f60718293a4b';

describe('the cursor of a list read newest first by a moment and then by id', () => {
  it('writes the moment in milliseconds and the id, and reads the same place back', () => {
    const at = new Date('2026-12-06T10:20:30.123Z');
    const cursor = cursorAfter({ at, id: new Types.ObjectId(ID) });

    expect(cursor).toBe(`${String(at.getTime())}_${ID}`);
    expect(TIME_ID_CURSOR_PATTERN.test(cursor)).toBe(true);
    expect(placeOfCursor(cursor)).toEqual({ at, id: new Types.ObjectId(ID) });
  });

  it('keeps two rows of the same moment apart by their ids', () => {
    const at = new Date('2026-12-06T10:20:30.000Z');
    const other = '65a1b2c3d4e5f60718293a4c';

    expect(cursorAfter({ at, id: new Types.ObjectId(ID) })).not.toBe(
      cursorAfter({ at, id: new Types.ObjectId(other) }),
    );
  });

  it.each([
    ['empty', ''],
    ['no id', '1765000000000'],
    ['no moment', `_${ID}`],
    ['an id that is not hexadecimal', '1765000000000_zzzzzzzzzzzzzzzzzzzzzzzz'],
    ['an id of the wrong length', '1765000000000_65a1b2c3'],
    ['upper-case hexadecimal', `1765000000000_${ID.toUpperCase()}`],
    ['a negative moment', `-1_${ID}`],
    ['a moment of 16 digits', `1765000000000000_${ID}`],
    ['an operator object', '{"$ne":1}'],
    ['whitespace around it', ` 1765000000000_${ID} `],
  ])('refuses a cursor that is %s', (_name, cursor) => {
    expect(TIME_ID_CURSOR_PATTERN.test(cursor)).toBe(false);
    expect(placeOfCursor(cursor)).toBeNull();
  });
});
