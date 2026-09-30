import { describe, expect, it } from 'vitest';
import { guideStepsSchema, type GuideStep } from '@app/shared';
import {
  emptyParagraph,
  emptyStep,
  imageBlock,
  moveItem,
  newId,
  removeAt,
  replaceAt,
  validateGuide,
} from './guideDraft.js';

describe('newId', () => {
  it('is unique across many calls and acceptable to the shared schema', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newId()));
    expect(ids.size).toBe(1000);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{1,40}$/);
  });
});

describe('moveItem', () => {
  it('moves an item up or down by one, without changing the original', () => {
    const list = ['a', 'b', 'c'];
    expect(moveItem(list, 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(list, 1, 1)).toEqual(['a', 'c', 'b']);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('leaves the list alone at either end or for an index that does not exist', () => {
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], 5, -1)).toEqual(['a', 'b']);
    expect(moveItem([], 0, 1)).toEqual([]);
  });
});

describe('removeAt / replaceAt', () => {
  it('removes or replaces exactly one item, in a copy', () => {
    const list = ['a', 'b', 'c'];
    expect(removeAt(list, 1)).toEqual(['a', 'c']);
    expect(replaceAt(list, 2, 'z')).toEqual(['a', 'b', 'z']);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('does nothing for an index that does not exist', () => {
    expect(removeAt(['a'], 3)).toEqual(['a']);
    expect(replaceAt(['a'], 3, 'z')).toEqual(['a']);
  });
});

describe('validateGuide', () => {
  const step = (overrides: Partial<GuideStep> = {}): GuideStep => ({
    id: newId(),
    title: 'כותרת',
    blocks: [],
    ...overrides,
  });

  it('has nothing to say about an empty guide or a complete one', () => {
    expect(validateGuide([])).toEqual([]);
    expect(
      validateGuide([
        step({ blocks: [{ id: newId(), type: 'paragraph', text: 'טקסט' }] }),
        step({ blocks: [{ id: newId(), type: 'image', imageId: 'a'.repeat(24), alt: 'תיאור' }] }),
      ]),
    ).toEqual([]);
  });

  it('names the step and item with each problem', () => {
    const problems = validateGuide([
      step(),
      step({ title: '  ', blocks: [emptyParagraph(), imageBlock('a'.repeat(24))] }),
    ]);
    expect(problems).toEqual([
      'שלב 2: חסרה כותרת',
      'שלב 2, פריט 1: הפסקה ריקה',
      'שלב 2, פריט 2: חסר תיאור לתמונה',
    ]);
  });

  it('agrees with the shared schema: what it accepts, the API accepts', () => {
    const fine = [
      step({
        blocks: [
          { id: newId(), type: 'paragraph', text: 'טקסט' },
          { id: newId(), type: 'image', imageId: 'b'.repeat(24), alt: 'תיאור' },
        ],
      }),
    ];
    expect(validateGuide(fine)).toEqual([]);
    expect(guideStepsSchema.safeParse(fine).success).toBe(true);

    const notFine = [emptyStep()];
    expect(validateGuide(notFine).length).toBeGreaterThan(0);
    expect(guideStepsSchema.safeParse(notFine).success).toBe(false);
  });
});
