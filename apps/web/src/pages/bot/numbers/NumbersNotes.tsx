import type { BotNumbers } from '@app/shared';
import { AssetAmount } from '../../../dna/money/AssetAmount.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import {
  BEYOND_RECORDED_AFTER,
  BEYOND_RECORDED_BEFORE,
  COMMISSION_LEFT_OUT_AFTER,
  COMMISSION_LEFT_OUT_BEFORE,
  NUMBERS_AS_OF,
  ordersLeftOutNote,
  unconfirmedNotice,
} from '../../../lib/bot-numbers/numbersWords.js';

/** The id of the notice about orders whose outcome is not known: the result and the position cards point at it. */
export const UNCONFIRMED_NOTICE_ID = 'bot-numbers-unconfirmed';

/**
 * What stands beside the four cards and qualifies them. First, and only while there is such an order, the notice that an order was sent and its
 * outcome never learned (ADR-12, known limit 6): it may have changed the result and the open position, so the page says they may be off.
 * Then what the numbers leave out, each in words and with its amount: coin sold beyond what the bot recorded buying (never "you deposited",
 * H1), commissions in a third coin, and confirmed orders the numbers could not use. Last, when the numbers are as of.
 */
export const NumbersNotes = ({ numbers }: { readonly numbers: BotNumbers }) => (
  <div className="flex flex-col gap-3">
    {numbers.trades.unconfirmed > 0 && (
      <div id={UNCONFIRMED_NOTICE_ID}>
        <Alert tone="info">{unconfirmedNotice(numbers.trades.unconfirmed)}</Alert>
      </div>
    )}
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
    <p className="text-small text-muted">{NUMBERS_AS_OF}</p>
  </div>
);
