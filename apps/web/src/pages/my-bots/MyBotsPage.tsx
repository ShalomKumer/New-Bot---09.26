import { Link } from 'react-router';
import { PageShell } from '../../dna/shell/PageShell.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { COLUMN_OPENS_FOR_LOAD_ERROR } from '../../dna/system/loadErrorLayout.js';
import { PageLoadError } from '../../dna/system/PageLoadError.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import { PANEL_EMPTY } from '../../home/panelContent.js';
import { BotRow } from './BotRow.js';
import { StartedNote } from './StartedNote.js';
import { useMyBotsPage } from './useMyBotsPage.js';

const TITLE = 'בוטים';

/** Nobody has a bot yet: a plain card with its sentence, a second line and the one orange button, to the strategies (no character: a page of money). */
const NoBots = () => {
  return (
    <Card as="section" aria-label={TITLE} className="items-start">
      <p className="text-lead">{PANEL_EMPTY.none}</p>
      <p className="text-small text-muted">{PANEL_EMPTY.ready}</p>
      <Link to="/strategies" className={buttonClassName('primary', 'px-8')}>
        {PANEL_EMPTY.toStrategies}
      </Link>
    </Card>
  );
};

/**
 * The person's own bots (docs/design/trading.md, round 3): a clean card for each, one under the other, with no character and no sticker.
 * What stops a bot is said by its own card and not by a banner over the page, so the same sentence is not read three times on one
 * screen. After a bot was started the page says what to do next at the exchange.
 */
export const MyBotsPage = () => {
  const {
    connections,
    failure,
    retry,
    handleToggleStatus,
    handleReplaceKey,
    handleDelete,
    started,
  } = useMyBotsPage();

  return (
    <PageShell title={TITLE}>
      <div className={`flex w-full max-w-3xl flex-col gap-6 pb-8 ${COLUMN_OPENS_FOR_LOAD_ERROR}`}>
        {/* Focusable for `RouteFocus`, which lands here after a client-side route change - and after a bot was deleted. */}
        <h1 tabIndex={-1} className="font-display text-display outline-none">
          {TITLE}
        </h1>

        {failure !== null ? (
          <PageLoadError error={failure.error} onRetry={retry} />
        ) : connections === null ? (
          <LoadingState onRefresh={retry} />
        ) : (
          <>
            {started !== undefined && <StartedNote connection={started} />}
            {connections.length === 0 ? (
              <NoBots />
            ) : (
              <ul role="list" aria-label={TITLE} className="flex flex-col gap-4">
                {connections.map((connection) => (
                  <BotRow
                    key={connection.id}
                    connection={connection}
                    onToggleStatus={handleToggleStatus}
                    onReplaceKey={handleReplaceKey}
                    onDelete={handleDelete}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </PageShell>
  );
};
