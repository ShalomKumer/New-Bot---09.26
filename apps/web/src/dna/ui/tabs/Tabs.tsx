import type { KeyboardEvent } from 'react';
import { nextTabIndex, panelDomId, readsRightToLeft, tabDomId } from './tabKeys.js';

export interface TabItem<Id extends string = string> {
  /** What the tab is called in the address and in the code (`details`), never shown. */
  readonly id: Id;
  /** The words on the tab. */
  readonly label: string;
}

export interface TabsProps<Id extends string = string> {
  readonly tabs: readonly TabItem<Id>[];
  /** The id of the chosen tab. */
  readonly selected: Id;
  readonly onSelect: (id: Id) => void;
  /** The name of the strip, for a screen reader ("חלקי החשבון"). */
  readonly label: string;
  /** The start of every id the strip and its panels use: a value of `useId`, shared with the `TabPanel`s. */
  readonly idBase: string;
  readonly className?: string;
}

// A target is 44 px; the chosen tab is told in three ways, not by colour alone: bold, a tint, and a green bar under it (and
// `aria-selected` for a screen reader). A tab that does not fit on one line wraps its words.
const TAB =
  'press-motion min-h-11 min-w-0 flex-1 cursor-pointer rounded-alert border-b-4 border-transparent px-3 py-2 text-center text-label text-muted hover:bg-surface-2 hover:text-ink aria-selected:border-brand aria-selected:bg-surface-2 aria-selected:font-semibold aria-selected:text-ink';

/**
 * The strip of tabs of a page of settings (docs/design/account.md, round 1; rule 1): a real tablist in a card of its own. Only
 * the chosen tab is in the tab order (the others are reached by the arrows), the arrows choose and move focus together, and only
 * the chosen tab names its panel. The panels are the caller's (`TabPanel`): they all stay in the page, so a flow that is open in
 * one survives a visit to another.
 */
export const Tabs = <Id extends string>({
  tabs,
  selected,
  onSelect,
  label,
  idBase,
  className = '',
}: TabsProps<Id>) => {
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = tabs.findIndex((tab) => tab.id === selected);
    const target = nextTabIndex(
      event.key,
      current,
      tabs.length,
      readsRightToLeft(event.currentTarget),
    );
    const next = target === undefined ? undefined : tabs[target];
    if (next === undefined) return;
    event.preventDefault();
    onSelect(next.id);
    document.getElementById(tabDomId(idBase, next.id))?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={move}
      className={`flex gap-1 rounded-card border border-line bg-surface p-1.5 shadow-(--sh-card) ${className}`.trim()}
    >
      {tabs.map((tab) => {
        const chosen = tab.id === selected;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={tabDomId(idBase, tab.id)}
            aria-selected={chosen}
            aria-controls={chosen ? panelDomId(idBase, tab.id) : undefined}
            tabIndex={chosen ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            className={TAB}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
};
