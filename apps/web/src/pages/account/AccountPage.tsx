import { PageShell } from '../../dna/shell/PageShell.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { PageLoadError } from '../../dna/system/PageLoadError.js';
import { AccountTabs } from './AccountTabs.js';
import { useAccountPage } from './useAccountPage.js';

const TITLE = 'החשבון שלי';

/**
 * The signed-in user's own account (docs/design/account.md): the title, then three tabs by what a person came to do - the name, the
 * address and the password; two-factor and the devices; the copy of one's data and the deletion - each with an index of its cards.
 * No character on it (rule 7). The page holds none of a card's markup: it asks the account for its summary and hands it to the tabs.
 */
export const AccountPage = () => {
  const { summary, failed, loadError, retry, tab, selectTab } = useAccountPage();

  return (
    <PageShell title={TITLE}>
      <div className="flex w-full max-w-5xl flex-col gap-6 pb-8">
        {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
        <h1 tabIndex={-1} className="font-display text-display outline-none">
          {TITLE}
        </h1>

        {summary === null && !failed && <LoadingState onRefresh={retry} />}
        {summary === null && failed && <PageLoadError error={loadError} onRetry={retry} />}
        {summary !== null && <AccountTabs summary={summary} tab={tab} onSelect={selectTab} />}
      </div>
    </PageShell>
  );
};
