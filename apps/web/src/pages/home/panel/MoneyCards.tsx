import type { BotNumbersEntry, NetworkTotals } from '@app/shared';
import type { Connection } from '../../../api/botsClient.js';
import { NumberCards } from '../../../dna/money/NumberCards.js';
import {
  balanceCardLabel,
  HOME_MONEY_AS_OF,
  HOME_MONEY_LIST_LABEL,
} from '../../../home/panelContent.js';
import { UNKNOWN_STRATEGY_NAME } from '../../../lib/bots/botWords.js';
import { BalanceSumCard } from '../../../trading/numbers/BalanceSumCard.js';
import { NumbersNotes } from '../../../trading/numbers/NumbersNotes.js';
import { ResultCard } from '../../../trading/numbers/ResultCard.js';
import { TradesCard } from '../../../trading/numbers/TradesCard.js';
import { openPositionSums } from './homeMoney.js';
import { PositionSumCard } from './PositionSumCard.js';

const UNCONFIRMED_ID = 'home-numbers-unconfirmed';

/**
 * The four cards of the real money, from the totals the server computed (the balance, the closed result and the trades, with every note that
 * qualifies them) and the one sum the page makes itself, the cost of the open positions per coin. The first card is named by the bot with one
 * bot and by the number of bots with several. Under the cards, what qualifies them: orders whose outcome is unknown, what was sold beyond
 * what was recorded, fees left out, orders left out (H1: none of it is dropped from the page).
 */
export const MoneyCards = ({
  totals,
  entries,
  bots,
}: {
  readonly totals: NetworkTotals;
  readonly entries: readonly BotNumbersEntry[];
  readonly bots: readonly Connection[];
}) => {
  const only = bots.length === 1 ? bots[0] : undefined;
  const label = balanceCardLabel(
    bots.length,
    only === undefined ? null : (only.bot?.name ?? UNKNOWN_STRATEGY_NAME),
  );
  const sums = openPositionSums(entries, new Set(bots.map((bot) => bot.id)));
  const describedBy = totals.trades.unconfirmed > 0 ? UNCONFIRMED_ID : undefined;

  return (
    <div className="flex flex-col gap-3">
      <NumberCards label={HOME_MONEY_LIST_LABEL} columns={4}>
        <BalanceSumCard
          label={label}
          balances={totals.balances}
          botsWithoutBalance={totals.botsWithoutBalance}
        />
        <PositionSumCard sums={sums} />
        <ResultCard results={totals.results} describedBy={describedBy} />
        <TradesCard trades={totals.trades} />
      </NumberCards>
      <NumbersNotes numbers={totals} noticeId={UNCONFIRMED_ID} asOf={HOME_MONEY_AS_OF} />
    </div>
  );
};
