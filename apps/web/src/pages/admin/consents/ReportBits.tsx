import { share } from './display.js';

/** A version is the date a text took effect; it is written the way the log and the person's page write it. */
export const Version = ({ version }: { readonly version: string }) => (
  <bdi dir="ltr">{version}</bdi>
);

/** A count, and its share of the total in brackets. */
export const Count = ({ part, total }: { readonly part: number; readonly total: number }) => (
  <>
    {part} <span className="text-ink-muted">({share(part, total)})</span>
  </>
);
