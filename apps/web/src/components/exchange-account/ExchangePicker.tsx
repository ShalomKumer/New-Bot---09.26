import { EXCHANGE_NAMES, exchangeIdSchema, isSupportedExchange } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import { useFocusOnMount } from '../../hooks/useFocusOnMount.js';

export interface ExchangePickerProps {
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
 * The first step: which exchange holds the sub-account. Every exchange the platform knows is
 * listed, so what is coming is visible, but only one that is both connected to the site and
 * supported by this strategy can be picked.
 */
export const ExchangePicker = ({ supportedExchanges, onPick }: ExchangePickerProps) => {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();

  return (
    <div className="flex flex-col gap-4">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold tracking-tight outline-none"
      >
        בחירת בורסה
      </h2>
      <p className="text-ink-muted">באיזו בורסה נמצא תת-החשבון שעליו הבוט יסחור?</p>

      <ul role="list" className="flex flex-col gap-3">
        {exchangeIdSchema.options.map((id) => {
          const availability = availabilityOf(id, supportedExchanges);
          return (
            <li key={id}>
              <button
                type="button"
                disabled={availability !== 'available'}
                onClick={() => onPick(id)}
                className="flex min-h-14 w-full flex-col items-start gap-0.5 rounded-xl border border-line bg-surface-secondary px-5 py-3 text-start transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-line"
              >
                <span className="font-medium tracking-tight">{EXCHANGE_NAMES[id]}</span>
                {availability !== 'available' && (
                  <span className="text-sm text-ink-muted">{NOTES[availability]}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
