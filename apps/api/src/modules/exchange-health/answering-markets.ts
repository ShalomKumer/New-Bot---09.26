import { exchangeIdSchema, exchangeNetworkSchema } from '@app/shared';
import type { ExchangeAdapterRegistry } from '../../exchanges/adapter.js';
import { isAnswering, marketKey, readHealth, type Market } from './exchange-health.js';

/**
 * Every market this deployment has an adapter for and that answers. The loops that ask an exchange something of their own (the account monitor,
 * the balance reader) take only bots of these: a bot of another market is not asked about, and neither is one whose exchange is down.
 */
export const answeringMarkets = async (adapters: ExchangeAdapterRegistry): Promise<Market[]> => {
  const health = await readHealth();
  return exchangeIdSchema.options.flatMap((exchange) =>
    exchangeNetworkSchema.options
      .filter((network) => adapters.resolve(exchange, network) !== undefined)
      .filter((network) => isAnswering(health.get(marketKey({ exchange, network }))))
      .map((network) => ({ exchange, network })),
  );
};
