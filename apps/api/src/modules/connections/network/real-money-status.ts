import { exchangeIdSchema, type ExchangeId } from '@app/shared';
import type { ExchangeAdapterRegistry } from '../../../exchanges/adapter.js';
import type { RealMoneyGate } from './real-money-gate.js';

/**
 * The exchanges a person can start a bot on with REAL money right now: the site has the real exchange open (`REAL_MONEY_OPEN`) AND this server
 * has the adapter of that exchange's real market (`BINANCE_MAINNET`). Both, because a page that offered the real exchange with only one of them
 * would send a request the server answers with a refusal or with 503. The same for every person: it says nothing of the caller, whose
 * two-factor and password the request itself proves.
 */
export const realMoneyExchanges = ({
  gate,
  adapters,
}: {
  readonly gate: RealMoneyGate;
  readonly adapters: ExchangeAdapterRegistry;
}): ExchangeId[] =>
  gate.isOpen()
    ? exchangeIdSchema.options.filter(
        (exchange) => adapters.resolve(exchange, 'mainnet') !== undefined,
      )
    : [];
