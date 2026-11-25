import type { HydratedDocument } from 'mongoose';
import type { ExchangeNetwork } from '@app/shared';
import type { Logger } from '../../../platform/logger.js';
import type { ExchangeAdapterRegistry } from '../../../exchanges/adapter.js';
import { BotModel } from '../../bots/bot.model.js';
import {
  exchangeAccountTaken,
  ExchangeNotSupportedByBotError,
  SameExchangeAccountError,
} from '../connection.errors.js';
import { isSubAccountHeld } from '../connection.helpers.js';
import type { Connection } from '../connection.model.js';
import type { CheckConnectionAccountInput } from '../connection.schemas.js';
import { assertExchangeAvailable, keyRefusalReason, verifyExchangeKey } from '../exchange-key.js';

export interface VerifyNewAccountDependencies {
  readonly adapters: ExchangeAdapterRegistry;
  readonly logger: Logger;
}

/**
 * Everything that decides whether a key may become the new account of the bot `current`, short
 * of writing it - the one place both the check and the move go through, so they cannot disagree.
 * Nothing here needs the exchange until the cheap, local refusals have had their say, and the
 * answer for a sub-account that is not free is the same whoever holds it.
 */
export const createVerifyNewAccount =
  ({ adapters, logger }: VerifyNewAccountDependencies) =>
  async (
    current: HydratedDocument<Connection>,
    input: CheckConnectionAccountInput,
    failure: (reason: string) => void,
    /**
     * Run after every refusal that needs nothing from the exchange (the strategy does not take it, this server has no adapter for it) and
     * BEFORE the key is sent: what a move of a bot of the real market asks of its owner - the password and a code - so that nothing is spent
     * on a request that could not have succeeded.
     */
    beforeKey?: () => Promise<void>,
  ): Promise<string> => {
    // A strategy that cannot be found cannot say what it supports: closed, like everything here.
    const bot = await BotModel.findById(current.botId).select('supportedExchanges');
    if (bot === null || !bot.supportedExchanges.includes(input.exchange)) {
      throw new ExchangeNotSupportedByBotError();
    }

    // The market of the bot must have an adapter here, or nothing below is worth asking of the person.
    assertExchangeAvailable({
      adapters,
      exchange: input.exchange,
      network: current.account.network as ExchangeNetwork,
    });
    await beforeKey?.();

    // The new account is on the market the bot is on: a bot never moves from one network to the other (docs/engine.md, 2026-11-25).
    const network = current.account.network as ExchangeNetwork;
    // The same check as starting a bot, withdrawal rule included: there is one door for keys.
    let exchangeUid: string;
    try {
      ({ exchangeUid } = await verifyExchangeKey({
        adapters,
        logger,
        exchange: input.exchange,
        network,
        credentials: { apiKey: input.apiKey, apiSecret: input.apiSecret },
      }));
    } catch (error) {
      const reason = keyRefusalReason(error);
      if (reason !== undefined) failure(reason);
      throw error;
    }

    // The account the bot is already on is not "another account": that is replacing a key.
    if (
      input.exchange === current.account.exchange &&
      exchangeUid === current.account.exchangeUid
    ) {
      failure('same_sub_account');
      throw new SameExchangeAccountError();
    }

    // Early and friendly; the unique index is what really decides, at the write.
    if (await isSubAccountHeld(input.exchange, network, exchangeUid)) {
      failure('sub_account_already_connected');
      throw exchangeAccountTaken();
    }

    return exchangeUid;
  };

/** What `createVerifyNewAccount` builds: the one check that both "can this key be the new account" and the move go through. */
export type VerifyNewAccount = ReturnType<typeof createVerifyNewAccount>;
