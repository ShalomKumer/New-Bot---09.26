import type { BotNumbers } from '@app/shared';
import { Link } from 'react-router';
import type { Connection } from '../../../api/botsClient.js';
import { textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { detailsLabel, PANEL_DETAILS, TABLE_HEADS } from '../../../home/panelContent.js';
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

/** One labelled figure of a bot's card. */
const Fact = ({
  label,
  children,
}: {
  readonly label: string;
  readonly children: React.ReactNode;
}) => (
  <div className="flex min-w-0 flex-col gap-0.5">
    <dt className="text-small text-muted">{label}</dt>
    <dd>{children}</dd>
  </div>
);

/**
 * The bots on the real exchange as CARDS, below 720 px: the same facts as the table, the bot's name a heading, its figures a list of
 * labelled facts, and the way to the bot at the end. One of the table and the cards is on the screen at a width; the other is not.
 */
export const BotCards = ({
  connections,
  numbers,
}: {
  readonly connections: readonly Connection[];
  readonly numbers: HomeNumbersLoad;
}) => {
  const byId =
    numbers.status === 'ready' ? numbersById(numbers.numbers.bots) : new Map<string, BotNumbers>();

  return (
    <ul role="list" className="flex flex-col gap-3 min-[720px]:hidden">
      {connections.map((connection) => {
        const botNumbers = byId.get(connection.id);
        const name = connection.bot?.name ?? UNKNOWN_STRATEGY_NAME;
        return (
          <li
            key={connection.id}
            className="flex flex-col gap-3 rounded-card border border-line bg-surface px-4 py-3.5 shadow-(--sh-card)"
          >
            <div className="flex items-start justify-between gap-3">
              <BotIdentity connection={connection} title="h3" />
              <BotStatePill state={botStateOf(connection)} />
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <Fact label={TABLE_HEADS.balance}>
                <MoneyCell load={numbers} numbers={botNumbers}>
                  {(n) => <BalanceFigure numbers={n} />}
                </MoneyCell>
              </Fact>
              <Fact label={TABLE_HEADS.position}>
                <MoneyCell load={numbers} numbers={botNumbers}>
                  {(n) => <PositionFigure numbers={n} />}
                </MoneyCell>
              </Fact>
              <Fact label={TABLE_HEADS.result}>
                <MoneyCell load={numbers} numbers={botNumbers}>
                  {(n) => <ResultFigure numbers={n} />}
                </MoneyCell>
              </Fact>
              <Fact label={TABLE_HEADS.trades}>
                <MoneyCell load={numbers} numbers={botNumbers}>
                  {(n) => <TradesFigure numbers={n} />}
                </MoneyCell>
              </Fact>
            </dl>
            <Link
              to={`/bots/${connection.id}`}
              aria-label={detailsLabel(name)}
              className={textActionClassName('link', 'self-end')}
            >
              {PANEL_DETAILS}
            </Link>
          </li>
        );
      })}
    </ul>
  );
};
