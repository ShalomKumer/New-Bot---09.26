import type { GuideBlock, GuideStep } from '@app/shared';

/**
 * A local, collision-safe key for a step or block. Not a secret and not an object id: the editor
 * only needs one that is unique inside the guide and stays put while items are moved around.
 */
export const newId = (): string =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/** A new step with no title and no blocks. */
export const emptyStep = (): GuideStep => ({ id: newId(), title: '', blocks: [] });

/** A new text block with no text. */
export const emptyParagraph = (): GuideBlock => ({ id: newId(), type: 'paragraph', text: '' });

/** A new picture block for an uploaded image, with its alt text still to be written. */
export const imageBlock = (imageId: string): GuideBlock => ({
  id: newId(),
  type: 'image',
  imageId,
  alt: '',
});

/** A copy of `list` with the item at `index` moved by `delta`; out of range leaves it as it was. */
export const moveItem = <T>(list: readonly T[], index: number, delta: -1 | 1): T[] => {
  const target = index + delta;
  const item = list[index];
  if (item === undefined || target < 0 || target >= list.length) return [...list];
  const next = [...list];
  next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
};

/** A copy of `list` without the item at `index`. */
export const removeAt = <T>(list: readonly T[], index: number): T[] =>
  list.filter((_, i) => i !== index);

/** A copy of `list` with the item at `index` replaced by `item`. */
export const replaceAt = <T>(list: readonly T[], index: number, item: T): T[] =>
  list.map((existing, i) => (i === index ? item : existing));
