import { EXCHANGE_NAMES, SUPPORTED_EXCHANGES } from '@app/shared';
import { BuildingBankIcon } from '../../../../dna/icons/icons.js';

/** The names of the exchanges that are wired up today, from the one list the start path reads (`SUPPORTED_EXCHANGES`), joined. */
export const supportedExchangeNames = (): string =>
  SUPPORTED_EXCHANGES.map((id) => EXCHANGE_NAMES[id]).join(', ');

/**
 * What the picture says about where the sub-accounts are: a tag with the name of each exchange that is wired up. Never a name that
 * the list does not hold, so the picture cannot get ahead of the product (iron rule H1); when another exchange is wired up its tag
 * appears here by itself.
 */
export const ExchangeTags = () => (
  <>
    {SUPPORTED_EXCHANGES.map((id) => (
      <span
        key={id}
        className="inline-flex min-h-8 items-center gap-2 rounded-full bg-surface-2 px-3 text-label font-semibold text-ink"
      >
        <BuildingBankIcon />
        <bdi>{EXCHANGE_NAMES[id]}</bdi>
      </span>
    ))}
  </>
);
