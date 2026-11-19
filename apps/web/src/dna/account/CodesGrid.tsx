export interface CodesGridProps {
  readonly codes: readonly string[];
  /** The id of the heading that names the list (the list is named by it, not by words of its own). */
  readonly labelledBy: string;
}

/**
 * A secret that is shown once (docs/design/account.md, rule 8): the backup codes in a monospace grid, left to right whatever way the
 * page reads, so a code is read and copied as it is. It is a list, named by the heading above it; copy, download and the one button
 * that says they were kept are the panel's.
 */
export const CodesGrid = ({ codes, labelledBy }: CodesGridProps) => (
  <ul
    role="list"
    aria-labelledby={labelledBy}
    dir="ltr"
    className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-alert border border-line bg-surface-2 px-4 py-3 font-mono text-label text-ink"
  >
    {codes.map((code) => (
      <li key={code}>{code}</li>
    ))}
  </ul>
);
