import type { ReactNode } from 'react';
import { panelDomId, tabDomId } from './tabKeys.js';

export interface TabPanelProps {
  /** The id of the tab this panel belongs to (a `TabItem.id`). */
  readonly id: string;
  /** Whether its tab is the chosen one: a panel that is not stays in the page, hidden, so what is open in it is not lost. */
  readonly selected: boolean;
  /** The same `idBase` as the strip's. */
  readonly idBase: string;
  readonly className?: string;
  readonly children: ReactNode;
}

/** What a tab shows: named by its tab, and hidden (not removed) while another tab is chosen. */
export const TabPanel = ({ id, selected, idBase, className = '', children }: TabPanelProps) => (
  <div
    role="tabpanel"
    id={panelDomId(idBase, id)}
    aria-labelledby={tabDomId(idBase, id)}
    hidden={!selected}
    className={className}
  >
    {children}
  </div>
);
