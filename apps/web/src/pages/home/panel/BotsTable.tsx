import type { BotNumbers } from '@app/shared';
import { Link } from 'react-router';
import type { Connection } from '../../../api/botsClient.js';
import { textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import {
  BOTS_TABLE_CAPTION,
  detailsLabel,
  PANEL_DETAILS,
  TABLE_HEADS,
} from '../../../home/panelContent.js';
import { botStateOf } from '../../../lib/bots/botState.js';
import { UNKNOWN_STRATEGY_NAME } from '../../../lib/bots/botWords.js';
import { BotStatePill } from '../../../trading/BotStatePill.js';
import { BotIdentity } from './BotIdentity.js';
import {
  BalanceFigure,
  MoneyCell,
  PositionFigure,
  ResultFigure,
  TradesFigure,
} from './BotMoneyCells.js';
import { numbersById } from './homeMoney.js';
import type { HomeNumbersLoad } from './useHomeNumbers.js';

const HEAD =
  'border-b border-line bg-surface-2 px-3 py-3 text-start text-small font-semibold text-muted';
const CELL = 'border-b border-line px-3 py-3.5 text-start align-top group-last:border-b-0';

/**
 * The bots on the real exchange as a TABLE, from 720 px (docs/design/home.md, the home of 2026-12-10): one row of the same shape for one bot
 * and for twenty, the bot as the row header, then its state, its free balance, what it holds and has not sold (the cost), its closed result
 * and its trades. A phone gets the same facts as cards (`BotCards`); one of the two is on the screen, the other is not in the page at all.
 * The money columns wait for the numbers, which are asked for apart from the bots: the rows never wait for them.
 */
export const BotsTable = ({
  connections,
  numbers,
}: {
  readonly connections: readonly Connection[];
  readonly numbers: HomeNumbersLoad;
}) => {
  const byId =
    numbers.status === 'ready' ? numbersById(numbers.numbers.bots) : new Map<string, BotNumbers>();

  return (
    <div
      role="region"
      aria-label={BOTS_TABLE_CAPTION}
      // A box that can scroll sideways is reached from the keyboard (WCAG 2.1.1): it takes focus and says what it holds.
      tabIndex={0}
      className="hidden overflow-x-auto rounded-card border border-line bg-surface shadow-(--sh-card) min-[720px]:block"
    >
      <table className="w-full min-w-[720px] border-separate border-spacing-0 text-field">
        <caption className="sr-only">{BOTS_TABLE_CAPTION}</caption>
        <thead>
          <tr>
            <th scope="col" className={HEAD}>
              {TABLE_HEADS.bot}
            </th>
            <th scope="col" className={HEAD}>
              {TABLE_HEADS.state}
            </th>
            <th scope="col" className={HEAD}>
              {TABLE_HEADS.balance}
            </th>
            <th scope="col" className={HEAD}>
              {TABLE_HEADS.position}
            </th>
            <th scope="col" className={HEAD}>
              {TABLE_HEADS.result}
            </th>
            <th scope="col" className={HEAD}>
              {TABLE_HEADS.trades}
            </th>
            <th scope="col" className={HEAD}>
              <span className="sr-only">{PANEL_DETAILS}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {connections.map((connection) => {
            const botNumbers = byId.get(connection.id);
            const name = connection.bot?.name ?? UNKNOWN_STRATEGY_NAME;
            return (
              <tr key={connection.id} className="group">
                <th scope="row" className={`${CELL} font-normal`}>
                  <BotIdentity connection={connection} title="span" />
                </th>
                <td className={`${CELL} whitespace-nowrap`}>
                  <BotStatePill state={botStateOf(connection)} />
                </td>
                <td className={CELL}>
                  <MoneyCell load={numbers} numbers={botNumbers}>
                    {(n) => <BalanceFigure numbers={n} />}
                  </MoneyCell>
                </td>
                <td className={CELL}>
                  <MoneyCell load={numbers} numbers={botNumbers}>
                    {(n) => <PositionFigure numbers={n} />}
                  </MoneyCell>
                </td>
                <td className={CELL}>
                  <MoneyCell load={numbers} numbers={botNumbers}>
                    {(n) => <ResultFigure numbers={n} />}
                  </MoneyCell>
                </td>
                <td className={CELL}>
                  <MoneyCell load={numbers} numbers={botNumbers}>
                    {(n) => <TradesFigure numbers={n} />}
                  </MoneyCell>
                </td>
                <td className={`${CELL} text-end`}>
                  <Link
                    to={`/bots/${connection.id}`}
                    aria-label={detailsLabel(name)}
                    className={textActionClassName('link')}
                  >
                    {PANEL_DETAILS}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
