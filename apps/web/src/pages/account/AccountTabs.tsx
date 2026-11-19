import { useId } from 'react';
import type { AccountSummary } from '../../api/authClient.js';
import { ACCOUNT_TABS, ACCOUNT_TABS_LABEL, type AccountTabId } from '../../account/tabs.js';
import { TabPanel } from '../../dna/ui/tabs/TabPanel.js';
import { Tabs } from '../../dna/ui/tabs/Tabs.js';
import { DataTab } from './tabs/DataTab.js';
import { DetailsTab } from './tabs/DetailsTab.js';
import { SecurityTab } from './tabs/SecurityTab.js';

export interface AccountTabsProps {
  readonly summary: AccountSummary;
  readonly tab: AccountTabId;
  readonly onSelect: (tab: AccountTabId) => void;
}

/**
 * The strip of three tabs and their panels (docs/design/account.md, round 1; rule 1). The panels all stay in the page and the ones that
 * are not chosen are hidden: a flow that is open in one (backup codes, a form half typed) is not lost by a visit to another, and
 * nothing is asked of the server again for it.
 */
export const AccountTabs = ({ summary, tab, onSelect }: AccountTabsProps) => {
  const idBase = useId();

  return (
    <div className="flex flex-col gap-5">
      <Tabs
        tabs={ACCOUNT_TABS}
        selected={tab}
        onSelect={(id) => onSelect(id as AccountTabId)}
        label={ACCOUNT_TABS_LABEL}
        idBase={idBase}
      />
      <TabPanel id="details" selected={tab === 'details'} idBase={idBase}>
        <DetailsTab summary={summary} selected={tab === 'details'} />
      </TabPanel>
      <TabPanel id="security" selected={tab === 'security'} idBase={idBase}>
        <SecurityTab summary={summary} selected={tab === 'security'} />
      </TabPanel>
      <TabPanel id="data" selected={tab === 'data'} idBase={idBase}>
        <DataTab selected={tab === 'data'} />
      </TabPanel>
    </div>
  );
};
