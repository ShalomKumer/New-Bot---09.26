import type { ReactNode } from 'react';

export interface SplitViewProps {
  /** From `useWideScreen`: the one place that knows the width. */
  readonly wide: boolean;
  readonly list: ReactNode;
  /** Drawn only on a wide screen; on a phone the rows are links or whole cards and there is no panel. */
  readonly panel: ReactNode;
  /**
   * `panel` (the default): the list is wide and the panel is 380 px at the end - a record's details beside the list of records. `reader`:
   * the other way, for a conversation - the list is 380 px and the reader beside it takes the rest (docs/design/support-thread.md).
   */
  readonly layout?: 'panel' | 'reader';
}

/** A list with its panel beside it on a wide screen (the panel at the end), and the list alone on a phone. */
export const SplitView = ({ wide, list, panel, layout = 'panel' }: SplitViewProps) =>
  wide ? (
    <div
      className={`grid items-start gap-6 ${
        layout === 'reader' ? 'grid-cols-[380px_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)_380px]'
      }`}
    >
      {list}
      {panel}
    </div>
  ) : (
    list
  );

export interface SidePanelProps {
  readonly id: string;
  /** The id of the panel's own heading. */
  readonly labelledBy: string;
  /**
   * Stays in view while a long list is read. Off for a panel that can be taller than the screen: its last action would be out of
   * reach, and a panel that holds a form is never sticky (rule 22 of docs/design.md).
   */
  readonly sticky?: boolean;
  /**
   * A sticky panel that can still be taller than the screen (a long message) keeps to the height of the window and scrolls inside, so
   * its heading and its last action are always in reach. It is a stop of the Tab key of its own, so a keyboard user can read its text
   * with the arrows before they reach the action at its end.
   */
  readonly scrolls?: boolean;
  readonly children: ReactNode;
}

/** The panel beside a list: a clean card under the bar, which is about 73 px high, so it stays clear of it. */
export const SidePanel = ({
  id,
  labelledBy,
  sticky = true,
  scrolls = false,
  children,
}: SidePanelProps) => (
  <aside
    id={id}
    aria-labelledby={labelledBy}
    tabIndex={scrolls ? 0 : undefined}
    className={`flex min-w-0 flex-col gap-4 rounded-card border border-line bg-surface p-(--sp-card) shadow-(--sh-card) ${
      sticky ? 'sticky top-24' : ''
    } ${scrolls ? 'max-h-[calc(100dvh-7rem)] overflow-y-auto' : ''}`.trim()}
  >
    {children}
  </aside>
);
