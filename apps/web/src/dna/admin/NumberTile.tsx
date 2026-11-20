import type { ReactNode } from 'react';

export interface TilesProps {
  /** Four tiles in two columns on a wide screen (the bots), where the others fit as many as the width holds. */
  readonly four?: boolean;
  /** `NumberTile`s: the group is one definition list, so each tile is a term and its value. */
  readonly children: ReactNode;
}

/** A group of tiles of numbers (docs/design/admin.md, "The consents report"). */
export const Tiles = ({ four = false, children }: TilesProps) => (
  <dl
    className={`grid gap-2 sm:gap-3 ${
      four
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1 sm:grid-cols-[repeat(auto-fit,minmax(112px,1fr))]'
    }`}
  >
    {children}
  </dl>
);

export interface NumberTileProps {
  /** The words on top: what is counted. */
  readonly label: string;
  readonly value: number;
  /** The share of the total, already written ("80%", "<1%", "—"); nothing for a count that has no total to be a share of. */
  readonly share?: string | undefined;
}

/**
 * One count: the words, the number in `<bdi class="num">`, and its share (rule 5 of docs/design/admin.md). On a wide screen the three
 * are a stack; on a phone a tile is one line, the words at the start and the number and the share at the end. The tile says everything
 * in words and figures: nothing about it is colour or size alone.
 */
export const NumberTile = ({ label, value, share }: NumberTileProps) => (
  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl bg-surface-2 px-4 py-3 sm:flex sm:flex-col sm:items-stretch sm:gap-0.5 sm:py-3.5">
    <dt className="text-small text-muted">{label}</dt>
    <dd className="flex flex-col items-end sm:items-start">
      <bdi className="num text-section font-semibold sm:text-title">{value}</bdi>
      {share !== undefined && (
        <>
          {' '}
          <span className="text-small text-muted">{share}</span>
        </>
      )}
    </dd>
  </div>
);
