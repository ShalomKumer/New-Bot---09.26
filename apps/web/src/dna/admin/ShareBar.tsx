export interface ShareBarProps {
  /** The part that has the version in force, the part that has another, and everyone: the rest is the ones who never accepted. */
  readonly accepted: number;
  readonly older: number;
  readonly total: number;
}

/**
 * A thin bar of the same three numbers the tiles beside it write (docs/design/admin.md): it is decoration only and is hidden from
 * assistive technology, so what it says is never only a colour or a length. Nothing is drawn when there is nobody to take a share of.
 */
export const ShareBar = ({ accepted, older, total }: ShareBarProps) =>
  total > 0 ? (
    <div
      aria-hidden="true"
      className="flex h-3 overflow-hidden rounded-full border-[1.5px] border-line-strong"
    >
      <i
        className="block h-full bg-brand"
        style={{ width: `${String((accepted * 100) / total)}%` }}
      />
      <i
        className="block h-full bg-line-strong"
        style={{ width: `${String((older * 100) / total)}%` }}
      />
    </div>
  ) : null;
