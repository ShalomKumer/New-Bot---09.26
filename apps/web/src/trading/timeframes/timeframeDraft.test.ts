import { describe, expect, it } from 'vitest';
import {
  ADD_BLOCKED,
  DIGITS_ERROR,
  DUPLICATE_ERROR,
  EMPTY_ERROR,
  FORMAT_ERROR,
  REMOVE_BLOCKED,
  addedNote,
  clearedNote,
  removeLabel,
  removedNote,
} from './timeframeContent.js';
import {
  canAddTimeframe,
  canRemoveTimeframe,
  checkNewTimeframe,
  sameList,
  withTimeframe,
  withoutTimeframe,
} from './timeframeDraft.js';

const LIST = ['1D', '4h', '1h', '30m'];

describe('checkNewTimeframe', () => {
  it('takes a value in the format of TradingView, as the list will hold it', () => {
    expect(checkNewTimeframe('15m', LIST)).toEqual({ ok: true, value: '15m' });
    expect(checkNewTimeframe('  2h ', LIST)).toEqual({ ok: true, value: '2h' });
    expect(checkNewTimeframe('1W', LIST)).toEqual({ ok: true, value: '1W' });
  });

  it('writes a day and a week in capitals, and leaves a minute and a month alone', () => {
    expect(checkNewTimeframe('3d', LIST)).toEqual({ ok: true, value: '3D' });
    expect(checkNewTimeframe('2w', LIST)).toEqual({ ok: true, value: '2W' });
    expect(checkNewTimeframe('3M', LIST)).toEqual({ ok: true, value: '3M' });
    expect(checkNewTimeframe('3m', LIST)).toEqual({ ok: true, value: '3m' });
  });

  it('says that nothing was typed', () => {
    expect(checkNewTimeframe('', LIST)).toEqual({ ok: false, error: EMPTY_ERROR });
    expect(checkNewTimeframe('   ', LIST)).toEqual({ ok: false, error: EMPTY_ERROR });
  });

  it('says what the format is when it is not that', () => {
    for (const bad of ['4H', 'h', '4', '0h', '04h', '1.5h', '4 h', 'four hours', '1y']) {
      expect(checkNewTimeframe(bad, LIST), bad).toEqual({ ok: false, error: FORMAT_ERROR });
    }
  });

  it('takes three digits and not four', () => {
    expect(checkNewTimeframe('999m', LIST)).toEqual({ ok: true, value: '999m' });
    expect(checkNewTimeframe('1000m', LIST)).toEqual({ ok: false, error: DIGITS_ERROR });
  });

  it('says that the list has it already, whether it is the same value or the same length', () => {
    expect(checkNewTimeframe('4h', LIST)).toEqual({ ok: false, error: DUPLICATE_ERROR });
    expect(checkNewTimeframe('1d', LIST)).toEqual({ ok: false, error: DUPLICATE_ERROR });
    expect(checkNewTimeframe('60m', LIST)).toEqual({ ok: false, error: DUPLICATE_ERROR });
    expect(checkNewTimeframe('24h', LIST)).toEqual({ ok: false, error: DUPLICATE_ERROR });
  });
});

describe('the draft of the list', () => {
  it('puts an added value where its length belongs, longest first', () => {
    expect(withTimeframe(LIST, '2h')).toEqual(['1D', '4h', '2h', '1h', '30m']);
    expect(withTimeframe(LIST, '1W')).toEqual(['1W', '1D', '4h', '1h', '30m']);
    expect(withTimeframe(LIST, '5m')).toEqual(['1D', '4h', '1h', '30m', '5m']);
  });

  it('takes a value out, and changes nothing it was given', () => {
    expect(withoutTimeframe(LIST, '1h')).toEqual(['1D', '4h', '30m']);
    expect(LIST).toEqual(['1D', '4h', '1h', '30m']);
  });

  it('knows when a value may leave: the list keeps one', () => {
    expect(canRemoveTimeframe(['1D', '4h'])).toBe(true);
    expect(canRemoveTimeframe(['1D'])).toBe(false);
  });

  it('knows when there is room: twelve at most', () => {
    const twelve = ['1m', '2m', '3m', '5m', '10m', '15m', '30m', '1h', '2h', '4h', '1D', '1W'];
    expect(canAddTimeframe(twelve.slice(0, 11))).toBe(true);
    expect(canAddTimeframe(twelve)).toBe(false);
  });

  it('tells a changed draft from one that was changed and changed back', () => {
    expect(sameList(LIST, [...LIST])).toBe(true);
    expect(sameList(LIST, withoutTimeframe(LIST, '1h'))).toBe(false);
    expect(sameList(LIST, withTimeframe(withoutTimeframe(LIST, '1h'), '1h'))).toBe(true);
    expect(sameList(['1D', '4h'], ['4h', '1D'])).toBe(false);
  });
});

describe('the words of the editor', () => {
  it('say the reasons a button cannot work, with the limits of the list in them', () => {
    expect(REMOVE_BLOCKED).toBe('חייב להישאר לפחות טווח אחד ברשימה');
    expect(ADD_BLOCKED).toBe('ברשימה כבר 12 טווחים');
  });

  it('name the thing that changed, so that the sentence agrees in gender', () => {
    expect(removedNote('1h')).toBe('הטווח שעה הוסר מהטיוטה. הרשימה תתעדכן רק אחרי השמירה.');
    expect(addedNote('4h')).toBe('הטווח 4 שעות נוסף לטיוטה. הרשימה תתעדכן רק אחרי השמירה.');
    expect(removeLabel('30m')).toBe('הסרה של הטווח 30 דקות');
    expect(clearedNote('1D')).toBe(
      'הטווח יום הוסר מהרשימה, ולכן הבחירה בטופס התנקתה. בחרו טווח אחר.',
    );
  });
});
