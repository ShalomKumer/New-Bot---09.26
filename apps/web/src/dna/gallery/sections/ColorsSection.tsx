import { GallerySection } from '../GallerySection.js';

// The tokens, each as a plain box with its name under it: a label drawn on a colour that is not made for text (an edge, a shelf) would
// itself be a contrast failure.
const SWATCHES: readonly (readonly [name: string, fill: string])[] = [
  ['bg', 'bg-bg'],
  ['surface', 'bg-surface'],
  ['surface-2', 'bg-surface-2'],
  ['ink', 'bg-ink'],
  ['muted', 'bg-muted'],
  ['line', 'bg-line'],
  ['line-strong', 'bg-line-strong'],
  ['brand', 'bg-brand'],
  ['link', 'bg-link'],
  ['cta', 'bg-cta'],
  ['cta-press', 'bg-cta-press'],
  ['butter', 'bg-butter'],
  ['sky', 'bg-sky'],
  ['up', 'bg-up'],
  ['down', 'bg-down'],
  ['danger', 'bg-danger'],
  ['danger-hover', 'bg-danger-hover'],
  ['danger-press', 'bg-danger-press'],
];

// The text pairs that docs/design.md measured and `tokens.test.ts` pins: the words in a colour, on the colour they sit on.
const PAIRS: readonly (readonly [label: string, fill: string, text: string])[] = [
  ['ink על bg', 'bg-bg', 'text-ink'],
  ['ink על surface', 'bg-surface', 'text-ink'],
  ['muted על bg', 'bg-bg', 'text-muted'],
  ['muted על surface', 'bg-surface', 'text-muted'],
  ['link על surface', 'bg-surface', 'text-link'],
  ['brand על surface', 'bg-surface', 'text-brand'],
  ['up על surface', 'bg-surface', 'text-up'],
  ['down על surface', 'bg-surface', 'text-down'],
  ['danger-text על surface', 'bg-surface', 'text-danger-text'],
  ['on-cta על cta', 'bg-cta', 'text-on-cta'],
  ['on-brand על brand', 'bg-brand', 'text-on-brand'],
  ['on-danger על danger', 'bg-danger', 'text-on-danger'],
  ['fixed-ink על butter', 'bg-butter', 'text-fixed-ink'],
  ['fixed-ink על sky', 'bg-sky', 'text-fixed-ink'],
];

/** The colour tokens, and the pairs of text and ground that were measured. */
export const ColorsSection = () => (
  <GallerySection
    title="צבעים"
    note="הטוקנים, ומתחתיהם הזוגות שנמדדו (ניגודיות 4.5:1 לטקסט). בכהה הכול מתחלף יחד."
  >
    <ul role="list" className="grid grid-cols-3 gap-3 sm:grid-cols-6">
      {SWATCHES.map(([name, fill]) => (
        <li key={name} className="flex flex-col gap-1">
          <span aria-hidden="true" className={`h-12 rounded-field border border-line ${fill}`} />
          <span className="text-caption text-muted" dir="ltr">
            {name}
          </span>
        </li>
      ))}
    </ul>

    <ul role="list" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {PAIRS.map(([label, fill, text]) => (
        <li
          key={label}
          className={`flex flex-col rounded-field border border-line px-3 py-2 ${fill} ${text}`}
        >
          <span className="text-body font-semibold">Aa אבג</span>
          <span className="text-caption">{label}</span>
        </li>
      ))}
    </ul>
  </GallerySection>
);
