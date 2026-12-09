import { describe, expect, it } from 'vitest';
import { GUIDE_LIMITS, guideStepsSchema, type GuideStep } from '@app/shared';
import { emptyParagraph, emptyStep, imageBlock, newId } from './guideDraft.js';
import { altField, messagesOf, textField, titleField, validateStep } from './guideProblems.js';

const step = (overrides: Partial<GuideStep> = {}): GuideStep => ({
  id: newId(),
  title: 'כותרת',
  blocks: [],
  ...overrides,
});

describe('validateStep', () => {
  it('has nothing to say about a step with no blocks or a complete one', () => {
    expect(validateStep(step(), 1)).toEqual([]);
    expect(
      validateStep(step({ blocks: [{ id: newId(), type: 'paragraph', text: 'טקסט' }] }), 1),
    ).toEqual([]);
    expect(
      validateStep(
        step({ blocks: [{ id: newId(), type: 'image', imageId: 'a'.repeat(24), alt: 'תיאור' }] }),
        2,
      ),
    ).toEqual([]);
  });

  it('names the step, by the place it has in the guide, and the item in the summary of each problem', () => {
    const problems = validateStep(
      step({ title: '  ', blocks: [emptyParagraph(), imageBlock('a'.repeat(24))] }),
      2,
    );

    expect(problems.map((problem) => problem.summary)).toEqual([
      'שלב 2: חסרה כותרת',
      'שלב 2, פריט 1: הפסקה ריקה',
      'שלב 2, פריט 2: חסר תיאור לתמונה',
    ]);
  });

  it('says what is wrong next to the field, and names the field by the key of the step or the item', () => {
    const empty = step({ title: '', blocks: [emptyParagraph(), imageBlock('a'.repeat(24))] });
    const [title, text, alt] = validateStep(empty, 1);

    expect(title).toMatchObject({ field: titleField(empty.id), message: 'חסרה כותרת' });
    expect(text).toMatchObject({ field: textField(empty.blocks[0]!.id), message: 'הפסקה ריקה' });
    expect(alt).toMatchObject({
      field: altField(empty.blocks[1]!.id),
      message: 'חסר תיאור לתמונה',
    });
  });

  it('refuses a text that is longer than the API takes, instead of cutting it', () => {
    const long = step({
      title: 'ש'.repeat(GUIDE_LIMITS.titleMax + 1),
      blocks: [
        { id: 'p1', type: 'paragraph', text: 'ש'.repeat(GUIDE_LIMITS.paragraphMax + 1) },
        {
          id: 'i1',
          type: 'image',
          imageId: 'a'.repeat(24),
          alt: 'ש'.repeat(GUIDE_LIMITS.altMax + 1),
        },
      ],
    });

    const problems = validateStep(long, 1);

    expect(problems.map((problem) => problem.message)).toEqual([
      `הכותרת יכולה להכיל עד ${GUIDE_LIMITS.titleMax} תווים`,
      `הפסקה יכולה להכיל עד ${GUIDE_LIMITS.paragraphMax} תווים`,
      `התיאור יכול להכיל עד ${GUIDE_LIMITS.altMax} תווים`,
    ]);
    expect(guideStepsSchema.safeParse([long]).success).toBe(false);
  });

  it('takes the limit itself: what is exactly as long as the API allows', () => {
    const limit = step({
      title: 'ש'.repeat(GUIDE_LIMITS.titleMax),
      blocks: [{ id: 'p1', type: 'paragraph', text: 'ש'.repeat(GUIDE_LIMITS.paragraphMax) }],
    });

    expect(validateStep(limit, 1)).toEqual([]);
    expect(guideStepsSchema.safeParse([limit]).success).toBe(true);
  });

  it('agrees with the shared schema: what it accepts, the API accepts', () => {
    const fine = step({
      blocks: [
        { id: newId(), type: 'paragraph', text: 'טקסט' },
        { id: newId(), type: 'image', imageId: 'b'.repeat(24), alt: 'תיאור' },
      ],
    });
    expect(validateStep(fine, 1)).toEqual([]);
    expect(guideStepsSchema.safeParse([fine]).success).toBe(true);

    const notFine = emptyStep();
    expect(validateStep(notFine, 1).length).toBeGreaterThan(0);
    expect(guideStepsSchema.safeParse([notFine]).success).toBe(false);
  });
});

describe('messagesOf', () => {
  it('gives the message of each field that has a problem, by its key', () => {
    const bad = step({ title: '' });
    const messages = messagesOf(validateStep(bad, 1));

    expect(messages.get(titleField(bad.id))).toBe('חסרה כותרת');
    expect(messages.size).toBe(1);
  });
});
