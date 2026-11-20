import { EXCHANGE_NAMES, exchangeIdSchema, isSupportedExchange } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import { useFocusOnMount } from '../hooks/useFocusOnMount.js';

export interface ExchangeChoiceProps {
  /** The exchanges the strategy runs on: the caller knows them, from the catalog or from the bot. */
  readonly supportedExchanges: readonly ExchangeId[];
  readonly onPick: (exchange: ExchangeId) => void;
}

type Availability = 'available' | 'soon' | 'not-for-strategy';

/** Whether an exchange can be picked for this strategy, is not supported yet, or is not offered by the strategy. */
const availabilityOf = (
  id: ExchangeId,
  supportedExchanges: readonly ExchangeId[],
): Availability => {
  if (!isSupportedExchange(id)) return 'soon';
  return supportedExchanges.includes(id) ? 'available' : 'not-for-strategy';
};

const NOTES: Readonly<Record<Exclude<Availability, 'available'>, string>> = {
  soon: 'בקרוב',
  'not-for-strategy': 'האסטרטגיה הזו אינה נתמכת בבורסה הזו',
};

/**
 * The first step: which exchange holds the sub-account (docs/design/trading.md, round 2). Every exchange the platform knows is listed, so
 * what is coming is visible, but only one that is both connected to the site and supported by this strategy can be picked. A choice that
 * cannot be made is `aria-disabled` with its reason beside it, in words, never `disabled`.
 */
export const ExchangeChoice = ({ supportedExchanges, onPick }: ExchangeChoiceProps) => {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();

  return (
    <div className="flex flex-col gap-4">
      <h2 ref={headingRef} tabIndex={-1} className="text-section font-semibold outline-none">
        בחירת בורסה
      </h2>
      <p className="text-muted">באיזו בורסה נמצא תת-החשבון שעליו הבוט יסחור?</p>

      <ul role="list" className="flex flex-col gap-3">
        {exchangeIdSchema.options.map((id) => {
          const availability = availabilityOf(id, supportedExchanges);
          const unavailable = availability !== 'available';
          return (
            <li key={id}>
              <button
                type="button"
                aria-disabled={unavailable || undefined}
                onClick={() => {
                  if (!unavailable) onPick(id);
                }}
                className={`press-motion flex min-h-14 w-full flex-col items-start gap-0.5 rounded-card border-[1.5px] px-5 py-3 text-start ${
                  unavailable
                    ? 'cursor-not-allowed border-line text-muted'
                    : 'cursor-pointer border-line-strong bg-surface hover:bg-surface-2'
                }`}
              >
                <span className="text-field font-semibold">
                  <bdi>{EXCHANGE_NAMES[id]}</bdi>
                </span>
                {unavailable && (
                  <span className="text-small text-muted">{NOTES[availability]}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
