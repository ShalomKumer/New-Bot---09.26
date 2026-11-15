/** How far a pupil travels from where it was drawn, in the drawing's own units (the eyes are 4.8 across). */
export const MAX_GAZE = { x: 4.5, y: 3 } as const;

/** Where the eyes look, as the distance of each eye's centre from where it was drawn. */
export interface Gaze {
  readonly x: number;
  readonly y: number;
}

export const STRAIGHT: Gaze = { x: 0, y: 0 };

/** The part of a box that gaze reads: where it is and how big. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const clamp = (value: number, limit: number): number => Math.max(-limit, Math.min(limit, value));

/**
 * Where to look to see `field` from `or`: toward the middle of the field, by how far it is (a field far off to one side
 * pulls the eyes all the way, one right below hardly at all), and along it as the person types (`progress`, 0 to 1,
 * from the start of the field to its end; the start of a field is on its right in a right-to-left one).
 */
export const gazeToward = (or: Box, field: Box, progress: number, rtl: boolean): Gaze => {
  const dx = field.left + field.width / 2 - (or.left + or.width / 2);
  const dy = field.top + field.height / 2 - (or.top + or.height / 2);
  const along = (Math.max(0, Math.min(1, progress)) * 2 - 1) * 2.2 * (rtl ? -1 : 1);

  // A field 400 px to one side pulls the eyes most of the way; the typing moves them a little along it; neither takes a pupil
  // past the edge of the eye.
  return {
    x: clamp((dx / 400) * MAX_GAZE.x * 0.7 + along, MAX_GAZE.x),
    y: clamp(dy / 180, 1) * MAX_GAZE.y,
  };
};

const TEXT_TYPES = new Set(['text', 'email', 'search', 'tel', 'url', 'number']);

/**
 * Whether Or must not look at this: a password, a code, a backup code (the rule for the whole site, docs/design/auth.md, rule 2).
 * Read from what the field says it is, never from what it holds - a password that was revealed is still one.
 */
export const isSecretField = (element: Element): boolean => {
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement))
    return false;
  if (element instanceof HTMLInputElement && element.type === 'password') return true;
  if (element.dataset['secret'] === 'true' || element.name === 'twoFactorCode') return true;
  return /(?:^|\s)(?:current-password|new-password|one-time-code)(?:\s|$)/.test(
    element.getAttribute('autocomplete') ?? '',
  );
};

/** Whether the person types words in it (and so the eyes follow along), as opposed to a box to tick, a button or a link. */
export const isTextEntry = (element: Element): boolean =>
  element instanceof HTMLTextAreaElement ||
  (element instanceof HTMLInputElement && TEXT_TYPES.has(element.type));
