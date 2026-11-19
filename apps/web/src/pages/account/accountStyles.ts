// The measures the cards of the account page share (docs/design/account.md, round 1): a field is 420 px wide, not the whole card; the
// buttons of a form are outlines at the start of the line and take the whole width under 520 px; a note under a form is small and quiet.

/** A field, or a block of fields: at most 420 px, the whole card on a phone. */
export const FIELD_WIDTH = 'w-full max-w-105';

/** The row of a form's buttons: side by side from 520 px, stacked under it, so the tab order is the visual order. */
export const ACTIONS = 'flex flex-col gap-3 min-[520px]:flex-row min-[520px]:items-center';

/** One button of that row (or alone): the whole width on a phone, its own width above it. */
export const ACTION = 'w-full min-[520px]:w-auto';

/** A note under a form or a field. */
export const NOTE = 'text-small text-muted';
