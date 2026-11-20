import { GUIDE_LIMITS } from '@app/shared';
import type { GuideStep } from '@app/shared';

/**
 * One thing that stops a guide from being saved: which field it is in, what to say next to the field, and the line of the summary that
 * links to it. The field is named by a key (`titleField`, `textField`, `altField`), so the page can mark it and the link can find it.
 */
export interface GuideProblem {
  readonly field: string;
  /** Under the field itself ("חסרה כותרת"). */
  readonly message: string;
  /** In the list of links at the bottom, with where the problem is ("שלב 2, פריט 1: הפסקה ריקה"). */
  readonly summary: string;
}

/** The keys of the fields a problem can be in; one per step title, paragraph text and picture description. */
export const titleField = (stepId: string): string => `title:${stepId}`;
export const textField = (blockId: string): string => `text:${blockId}`;
export const altField = (blockId: string): string => `alt:${blockId}`;

/**
 * What must be fixed before the guide can be saved, field by field, in words an admin can act on. The API checks all of this again; this
 * only spares a round trip and says where each problem is. A text box never cuts what is pasted, so a text that is too long is a
 * problem here and not a cut.
 */
export const validateGuide = (steps: readonly GuideStep[]): GuideProblem[] => {
  const problems: GuideProblem[] = [];
  steps.forEach((step, stepIndex) => {
    const where = `שלב ${stepIndex + 1}`;
    const title = step.title.trim();
    if (title === '') {
      problems.push({
        field: titleField(step.id),
        message: 'חסרה כותרת',
        summary: `${where}: חסרה כותרת`,
      });
    } else if (title.length > GUIDE_LIMITS.titleMax) {
      problems.push({
        field: titleField(step.id),
        message: `הכותרת יכולה להכיל עד ${GUIDE_LIMITS.titleMax} תווים`,
        summary: `${where}: הכותרת ארוכה מדי`,
      });
    }

    step.blocks.forEach((block, blockIndex) => {
      const at = `${where}, פריט ${blockIndex + 1}`;
      if (block.type === 'paragraph') {
        const text = block.text.trim();
        if (text === '') {
          problems.push({
            field: textField(block.id),
            message: 'הפסקה ריקה',
            summary: `${at}: הפסקה ריקה`,
          });
        } else if (text.length > GUIDE_LIMITS.paragraphMax) {
          problems.push({
            field: textField(block.id),
            message: `הפסקה יכולה להכיל עד ${GUIDE_LIMITS.paragraphMax} תווים`,
            summary: `${at}: הפסקה ארוכה מדי`,
          });
        }
        return;
      }
      const alt = block.alt.trim();
      if (alt === '') {
        problems.push({
          field: altField(block.id),
          message: 'חסר תיאור לתמונה',
          summary: `${at}: חסר תיאור לתמונה`,
        });
      } else if (alt.length > GUIDE_LIMITS.altMax) {
        problems.push({
          field: altField(block.id),
          message: `התיאור יכול להכיל עד ${GUIDE_LIMITS.altMax} תווים`,
          summary: `${at}: התיאור ארוך מדי`,
        });
      }
    });
  });
  return problems;
};

/** The message of each field that has a problem, by its key; a field that is fine has none. */
export const messagesOf = (problems: readonly GuideProblem[]): ReadonlyMap<string, string> =>
  new Map(problems.map((problem) => [problem.field, problem.message]));
