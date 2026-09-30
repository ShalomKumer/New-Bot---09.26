import { describe, expect, it } from 'vitest';
import { EXCHANGE_NAMES, exchangeIdSchema } from './exchange.js';
import {
  GUIDE_LIMITS,
  guideImagePath,
  guideStepsSchema,
  imageIdsOf,
  saveGuideSchema,
  type GuideStep,
} from './guide.js';

const IMAGE_ID = 'a'.repeat(24);

const step = (overrides: Partial<GuideStep> = {}): GuideStep => ({
  id: 's1',
  title: 'פתיחת תת-חשבון',
  blocks: [
    { id: 'b1', type: 'paragraph', text: 'נכנסים להגדרות.' },
    { id: 'b2', type: 'image', imageId: IMAGE_ID, alt: 'מסך ההגדרות' },
  ],
  ...overrides,
});

describe('guideStepsSchema', () => {
  it('accepts an empty guide and a normal one', () => {
    expect(guideStepsSchema.safeParse([]).success).toBe(true);
    expect(guideStepsSchema.safeParse([step()]).success).toBe(true);
  });

  it('accepts a step with no blocks', () => {
    expect(guideStepsSchema.safeParse([step({ blocks: [] })]).success).toBe(true);
  });

  it('refuses a step with no title, or a blank one', () => {
    expect(guideStepsSchema.safeParse([step({ title: '' })]).success).toBe(false);
    expect(guideStepsSchema.safeParse([step({ title: '   ' })]).success).toBe(false);
  });

  it('refuses a blank paragraph', () => {
    const blocks = [{ id: 'b1', type: 'paragraph', text: '   ' }] as const;
    expect(guideStepsSchema.safeParse([step({ blocks: [...blocks] })]).success).toBe(false);
  });

  it('refuses an image with no description - it would be invisible to a screen reader', () => {
    const blocks = [{ id: 'b1', type: 'image', imageId: IMAGE_ID, alt: ' ' }] as const;
    expect(guideStepsSchema.safeParse([step({ blocks: [...blocks] })]).success).toBe(false);
  });

  it.each([
    ['a URL', 'https://evil.example/x.png'],
    ['a path', '../../etc/passwd'],
    ['an uppercase id', 'A'.repeat(24)],
    ['a short id', 'a'.repeat(23)],
    ['a long id', 'a'.repeat(25)],
  ])('refuses an image reference that is %s', (_label, imageId) => {
    const blocks = [{ id: 'b1', type: 'image', imageId, alt: 'x' }] as const;
    expect(guideStepsSchema.safeParse([step({ blocks: [...blocks] })]).success).toBe(false);
  });

  it('refuses an unknown block type, and fields the schema does not name', () => {
    const unknownType = [{ id: 'b1', type: 'html', text: '<script>' }];
    expect(guideStepsSchema.safeParse([{ ...step(), blocks: unknownType }]).success).toBe(false);

    const extra = [{ id: 'b1', type: 'paragraph', text: 'x', html: '<b>x</b>' }];
    expect(guideStepsSchema.safeParse([{ ...step(), blocks: extra }]).success).toBe(false);
    expect(guideStepsSchema.safeParse([{ ...step(), onclick: 'x' }]).success).toBe(false);
  });

  it('refuses an id that is not the expected shape', () => {
    expect(guideStepsSchema.safeParse([step({ id: '' })]).success).toBe(false);
    expect(guideStepsSchema.safeParse([step({ id: 'has space' })]).success).toBe(false);
    expect(guideStepsSchema.safeParse([step({ id: 'x'.repeat(41) })]).success).toBe(false);
  });

  it('refuses duplicate ids - between steps, between blocks, and across the two', () => {
    expect(guideStepsSchema.safeParse([step(), step()]).success).toBe(false);

    const sameBlock = step({
      blocks: [
        { id: 'b1', type: 'paragraph', text: 'a' },
        { id: 'b1', type: 'paragraph', text: 'b' },
      ],
    });
    expect(guideStepsSchema.safeParse([sameBlock]).success).toBe(false);

    const blockUsesStepId = step({ blocks: [{ id: 's1', type: 'paragraph', text: 'a' }] });
    expect(guideStepsSchema.safeParse([blockUsesStepId]).success).toBe(false);
  });

  describe('boundaries', () => {
    it('accepts exactly the maximum and refuses one more', () => {
      const steps = (count: number) =>
        Array.from({ length: count }, (_, i) => step({ id: `s${i}`, blocks: [] }));
      expect(guideStepsSchema.safeParse(steps(GUIDE_LIMITS.maxSteps)).success).toBe(true);
      expect(guideStepsSchema.safeParse(steps(GUIDE_LIMITS.maxSteps + 1)).success).toBe(false);

      const blocks = (count: number) =>
        Array.from({ length: count }, (_, i) => ({
          id: `b${i}`,
          type: 'paragraph' as const,
          text: 'x',
        }));
      expect(
        guideStepsSchema.safeParse([step({ blocks: blocks(GUIDE_LIMITS.maxBlocksPerStep) })])
          .success,
      ).toBe(true);
      expect(
        guideStepsSchema.safeParse([step({ blocks: blocks(GUIDE_LIMITS.maxBlocksPerStep + 1) })])
          .success,
      ).toBe(false);

      const longTitle = (length: number) => [step({ title: 'x'.repeat(length) })];
      expect(guideStepsSchema.safeParse(longTitle(GUIDE_LIMITS.titleMax)).success).toBe(true);
      expect(guideStepsSchema.safeParse(longTitle(GUIDE_LIMITS.titleMax + 1)).success).toBe(false);

      const longText = (length: number) => [
        step({ blocks: [{ id: 'b1', type: 'paragraph', text: 'x'.repeat(length) }] }),
      ];
      expect(guideStepsSchema.safeParse(longText(GUIDE_LIMITS.paragraphMax)).success).toBe(true);
      expect(guideStepsSchema.safeParse(longText(GUIDE_LIMITS.paragraphMax + 1)).success).toBe(
        false,
      );
    });
  });

  it('keeps text as it was written, apart from the outer whitespace', () => {
    const parsed = guideStepsSchema.parse([
      step({ blocks: [{ id: 'b1', type: 'paragraph', text: '  <b>שורה 1</b>\nשורה 2  ' }] }),
    ]);
    expect(parsed[0]?.blocks[0]).toMatchObject({ text: '<b>שורה 1</b>\nשורה 2' });
  });
});

describe('saveGuideSchema', () => {
  it('needs a version, and refuses a negative, fractional or missing one', () => {
    expect(saveGuideSchema.safeParse({ expectedVersion: 0, steps: [] }).success).toBe(true);
    expect(saveGuideSchema.safeParse({ expectedVersion: -1, steps: [] }).success).toBe(false);
    expect(saveGuideSchema.safeParse({ expectedVersion: 1.5, steps: [] }).success).toBe(false);
    expect(saveGuideSchema.safeParse({ steps: [] }).success).toBe(false);
  });

  it('refuses fields it does not name', () => {
    expect(
      saveGuideSchema.safeParse({ expectedVersion: 0, steps: [], exchange: 'x' }).success,
    ).toBe(false);
  });
});

describe('imageIdsOf', () => {
  it('lists each referenced image once, across steps', () => {
    const other = 'b'.repeat(24);
    const steps = [
      step(),
      step({
        id: 's2',
        blocks: [
          { id: 'c1', type: 'image', imageId: IMAGE_ID, alt: 'שוב' },
          { id: 'c2', type: 'image', imageId: other, alt: 'אחר' },
          { id: 'c3', type: 'paragraph', text: 'x' },
        ],
      }),
    ];
    expect(imageIdsOf(steps).sort()).toEqual([IMAGE_ID, other].sort());
    expect(imageIdsOf([])).toEqual([]);
  });
});

describe('guideImagePath', () => {
  it('points at the image route', () => {
    expect(guideImagePath(IMAGE_ID)).toBe(`/api/guide-images/${IMAGE_ID}`);
  });
});

describe('EXCHANGE_NAMES', () => {
  it('names every exchange the platform knows', () => {
    for (const id of exchangeIdSchema.options) {
      expect(EXCHANGE_NAMES[id]).toBeTruthy();
    }
  });
});
