/**
 * The card of a page that did not load is centred on the PAGE, not in the narrow column the page's own content has (`max-w-3xl`, a column
 * that starts at the edge of the page): a column that holds the card (`data-load-error`, set by `LoadErrorCard`) stops being narrow, and
 * the heading and the back link above it stay at the start. A whole class name, so that Tailwind finds it; `loadErrorLayout.test.ts` fails
 * for a page that shows `PageLoadError` in a narrow column without it.
 */
export const COLUMN_OPENS_FOR_LOAD_ERROR = 'has-[[data-load-error]]:max-w-none';
