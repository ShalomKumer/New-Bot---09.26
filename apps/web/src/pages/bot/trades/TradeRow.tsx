import type { BotTradeRow } from '@app/shared';
import { AssetAmount } from '../../../dna/money/AssetAmount.js';
import { Moment } from '../../../dna/ui/Moment.js';
import { Num } from '../../../dna/ui/Num.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { SIDE_WORDS } from '../../../lib/bots/proposalWords.js';
import {
  hasNoFigures,
  showsEndMoment,
  tradeFiguresOf,
} from '../../../lib/bot-trades/tradeFacts.js';
import {
  AVERAGE_PRICE_LABEL,
  ENDED_AT_LABEL,
  FIGURES_NOT_RECORDED,
  OTHER_ACCOUNT,
  OTHER_NETWORK,
  QUANTITY_LABEL,
  SIGNAL_AT_LABEL,
  TOTAL_LABEL,
  TRADE_STATUS_FLAG,
  tradeStatusNote,
} from '../../../lib/bot-trades/tradeWords.js';
import { NETWORK_WORDS } from '../../../lib/bot-numbers/numbersWords.js';
import { formatWrittenPrice } from '../../../lib/money/writtenPrice.js';
import { TRADE_FLAG_KINDS } from './tradeFlagKinds.js';

/** The id a row has in the page, so the focus can be sent to it. */
export const tradeRowId = (id: string): string => `trade-row-${id}`;

export interface TradeRowProps {
  readonly trade: BotTradeRow;
}

/**
 * One order of the bot: the side and the state in words (the side a quiet flag with no icon, so it is never read as a gain or a loss), the
 * pair, the moment the alert came, what became of the order, and - for an order that traded - what the exchange filled. Every figure is the
 * exchange's own, before commissions, and names its coin; a figure that was not recorded is words and never a "0". A row is facts: nothing
 * on it says what the order earned. It is focusable by script only, so the focus can land on the first row a page adds when that page leaves
 * no button behind, and it keeps the ring of the focus (drawn inside the card): a keyboard user must see where it went (iron rule A3).
 */
export const TradeRow = ({ trade }: TradeRowProps) => {
  const figures = tradeFiguresOf(trade);
  const note = tradeStatusNote(trade);

  return (
    <li
      id={tradeRowId(trade.id)}
      tabIndex={-1}
      className="flex flex-col gap-2 px-4 py-3 focus-visible:outline-offset-[-4px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex flex-wrap items-center gap-3">
          <Flag kind="quiet">{SIDE_WORDS[trade.side]}</Flag>
          <Flag kind={TRADE_FLAG_KINDS[trade.status]}>{TRADE_STATUS_FLAG[trade.status]}</Flag>
        </div>
        <p className="text-small text-muted">
          <Num>{trade.symbol}</Num>
        </p>
      </div>

      {/* Each moment is a unit of its own, so on a narrow screen a date is never broken in the middle: the second moves under the first. */}
      <p className="flex flex-wrap gap-x-4 gap-y-0.5 text-small text-muted">
        <span>
          {SIGNAL_AT_LABEL} <Moment iso={trade.signalAt} />
        </span>
        {showsEndMoment(trade) && trade.completedAt !== null && (
          <span>
            {ENDED_AT_LABEL} <Moment iso={trade.completedAt} />
          </span>
        )}
      </p>

      {note !== null && <p className="text-small">{note}</p>}

      {figures !== null &&
        (hasNoFigures(figures) ? (
          <p className="text-small text-muted">{FIGURES_NOT_RECORDED}</p>
        ) : (
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-small">
            {figures.quantity !== null && (
              <span>
                <span className="text-muted">{QUANTITY_LABEL}</span>{' '}
                <AssetAmount
                  value={figures.quantity.value}
                  asset={figures.quantity.asset}
                  quantity
                />
              </span>
            )}
            {figures.total !== null && (
              <span>
                <span className="text-muted">{TOTAL_LABEL}</span>{' '}
                <AssetAmount value={figures.total.value} asset={figures.total.asset} />
              </span>
            )}
            {figures.averagePrice !== null && (
              <span>
                <span className="text-muted">{AVERAGE_PRICE_LABEL}</span>{' '}
                <Num>
                  {formatWrittenPrice(figures.averagePrice.value)} {figures.averagePrice.asset}
                </Num>
              </span>
            )}
          </p>
        ))}

      {trade.otherNetwork !== null && (
        <p className="text-small">
          {OTHER_NETWORK} {NETWORK_WORDS[trade.otherNetwork]}
        </p>
      )}

      {trade.otherAccountLabel !== null && (
        <p className="text-small text-muted">
          {OTHER_ACCOUNT} <Num>{trade.otherAccountLabel}</Num>
        </p>
      )}
    </li>
  );
};
