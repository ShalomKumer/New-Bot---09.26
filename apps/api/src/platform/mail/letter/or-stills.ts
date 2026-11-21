import { readFileSync } from 'node:fs';
import type { InlineImage } from '../mailer.js';
import type { OrFace } from './letter.types.js';

/**
 * `apps/api/assets/mail/`: the same four folders up from `src/platform/mail/letter/` and from `dist/platform/mail/letter/`
 * (`rootDir` is `src`), so the path holds in development, in the tests and in the build.
 */
const ASSETS = new URL('../../../../assets/mail/', import.meta.url);

/** The size Or is shown at in a letter, in CSS pixels (80 wide on a phone); the PNG has twice as many pixels. */
export const OR_SHOWN = { width: 96, height: 113, phoneWidth: 80 } as const;

const read: Partial<Record<OrFace, InlineImage>> = {};

/**
 * Reads both stills now. The letter mailer calls it when the app is built, so a build or a deploy that left
 * `apps/api/assets/mail/` behind fails at boot instead of at the first person who asks for a link.
 */
export const readOrStills = (): readonly InlineImage[] => [orStill('calm'), orStill('happy')];

/** Or's still for a face, embedded in the mail by its `cid`; each file is read once, and kept. */
export const orStill = (face: OrFace): InlineImage => {
  const known = read[face];
  if (known !== undefined) return known;
  const still: InlineImage = {
    cid: `or-${face}`,
    filename: `or-${face}.png`,
    contentType: 'image/png',
    content: readFileSync(new URL(`or-${face}.png`, ASSETS)),
  };
  read[face] = still;
  return still;
};
