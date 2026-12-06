import type { BotNumbers } from '@app/shared';
import { AssetAmount } from '../../dna/money/AssetAmount.js';
import {
  BEYOND_RECORDED_AFTER,
  BEYOND_RECORDED_BEFORE,
  COMMISSION_LEFT_OUT_AFTER,
  COMMISSION_LEFT_OUT_BEFORE,
  NUMBERS_AS_OF,
  ordersLeftOutNote,
} from '../../lib/bot-numbers/numbersWords.js';
import { UNCONFIRMED_NOTICE_ID, UnconfirmedNotice } from './UnconfirmedNotice.js';

/**
 * What qualifies a set of numbers, whether they are one bot's or the totals of a network: the part of `BotNumbers` and of `NetworkTotals`
 * that both have, so the same words stand beside both.
 */
export type NumbersQualifiers = Pick<
  BotNumbers,
  'beyondRecorded' | 'commissionsLeftOut' | 'ordersLeftOut'
> & { readonly trades: Pick<BotNumbers['trades'], 'unconfirmed'> };

export interface NumbersNotesProps {
  readonly numbers: NumbersQualifiers;
  /** The id of the notice about unconfirmed orders, so that the cards can point at it; one per block on a page. */
  readonly noticeId?: string;
  /** The sentence of when the numbers are as of, or `null` when the page says it once for all its blocks. */
  readonly asOf?: string | null;
}

/**
 * What stands beside the cards and qualifies them. First, and only while there is such an order, the notice that an order was sent and its
 * outcome never learned: it may have changed the result and the open position, so the page says they may be off. Then what the numbers
 * leave out, each in words and with its amount: coin sold beyond what the bot recorded buying (never "you deposited", H1), commissions in a
 * third coin, and confirmed orders the numbers could not use. Last, when the numbers are as of.
 */
export const NumbersNotes = ({
  numbers,
  noticeId = UNCONFIRMED_NOTICE_ID,
  asOf = NUMBERS_AS_OF,
}: NumbersNotesProps) => (
  <div className="flex flex-col gap-3">
    <UnconfirmedNotice count={numbers.trades.unconfirmed} id={noticeId} />
    {numbers.beyondRecorded.map((entry) => (
      <p key={`beyond-${entry.asset}`} className="text-small text-muted">
        {BEYOND_RECORDED_BEFORE}
        <AssetAmount value={entry.amount} asset={entry.asset} quantity />
        {BEYOND_RECORDED_AFTER}
      </p>
    ))}
    {numbers.commissionsLeftOut.map((entry) => (
      <p key={`commission-${entry.asset}`} className="text-small text-muted">
        {COMMISSION_LEFT_OUT_BEFORE}
        <AssetAmount value={entry.amount} asset={entry.asset} quantity />
        {COMMISSION_LEFT_OUT_AFTER}
      </p>
    ))}
    {numbers.ordersLeftOut > 0 && (
      <p className="text-small text-muted">{ordersLeftOutNote(numbers.ordersLeftOut)}</p>
    )}
    {asOf !== null && <p className="text-small text-muted">{asOf}</p>}
  </div>
);
