import { EXCHANGE_NAMES } from '@app/shared';
import { Link } from 'react-router';
import type { Connection } from '../../../api/botsClient.js';
import { useWaitingDecisions } from '../../../contexts/WaitingDecisionsContext.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Num } from '../../../dna/ui/Num.js';
import { botStateOf } from '../../../lib/bots/botState.js';
import { UNKNOWN_STRATEGY_NAME } from '../../../lib/bots/botWords.js';
import { HELD_FLAG } from '../../../lib/bots/heldOrderWords.js';
import { MODE_WORDS } from '../../../lib/bots/modeWords.js';
import { WAITING_FLAG } from '../../../lib/bots/proposalWords.js';
import { detailsLabel, PANEL_DETAILS } from '../../../home/panelContent.js';
import { BotStatePill } from '../../../trading/BotStatePill.js';

/**
 * One bot as a row (docs/design/home.md, the "רשימה" layout): the strategy's name (`h3`), "ETHUSDT · 4h · Binance · <the sub-account's
 * label>" with the pair and the timeframe set apart left to right, the state, and the link to the bots page, whose accessible name says
 * which bot (the visible word is inside it) and leads to that bot's own page. Nothing here turns a bot on or off: that act says its
 * consequence first, on the bots page.
 * The reason a system-disabled bot gives is a server's text and stays on that page (S4).
 */
export const PanelBotRow = ({ connection }: { readonly connection: Connection }) => {
  const name = connection.bot?.name ?? UNKNOWN_STRATEGY_NAME;
  const { exchange, label } = connection.account;
  const { proposalBotIds, heldBotIds } = useWaitingDecisions();
  const proposalWaits = proposalBotIds.has(connection.id);
  const orderWaits = heldBotIds.has(connection.id);

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-line px-4.5 py-3.5 first:border-t-0 min-[720px]:grid-cols-[minmax(0,1fr)_auto_auto]">
      <div className="col-span-2 min-w-0 min-[720px]:col-span-1">
        <h3 className="text-field font-semibold">{name}</h3>
        <p className="text-small text-muted">
          {connection.bot !== null && (
            <>
              <Num>{connection.bot.symbol}</Num> · <Num>{connection.bot.timeframe}</Num> ·{' '}
            </>
          )}
          {EXCHANGE_NAMES[exchange]} · {label}
          {/* A manual bot says so in its row (docs/design/data-pages.md); an automatic one is the usual and says nothing. */}
          {connection.mode === 'manual' && <> · {MODE_WORDS.manual}</>}
        </p>
      </div>
      {/* A grid item is stretched across its column: on a phone the pill would fill the row, so it sits in a box that shrinks to it. */}
      <div className="flex flex-wrap items-center gap-2 justify-self-start">
        <BotStatePill state={botStateOf(connection)} />
        {proposalWaits && <Flag kind="notice">{WAITING_FLAG}</Flag>}
        {orderWaits && <Flag kind="notice">{HELD_FLAG}</Flag>}
      </div>
      <Link
        to={`/bots/${connection.id}`}
        aria-label={detailsLabel(name)}
        className={textActionClassName('link', 'justify-self-end')}
      >
        {PANEL_DETAILS}
      </Link>
    </li>
  );
};
