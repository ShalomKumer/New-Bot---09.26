import type { HydratedDocument } from 'mongoose';
import type { BotStatus, ExchangeId } from '@app/shared';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import type { RequestMeta } from '../auth/auth.types.js';
import type { BotNotifier } from './bot-notifier.js';
import type { Bot } from './bot.model.js';
import type { ChangeBotStatusInput, CreateBotInput, UpdateBotInput } from './bot.schemas.js';
import type { SymbolMarket } from './symbol-check/symbol-check.js';

/** The catalog is the only view a regular (signed-in, non-admin) user gets. */
export interface CatalogBot {
  readonly id: string;
  readonly name: string;
  readonly shortDescription: string | undefined;
  readonly description: string | undefined;
  readonly symbol: string;
  readonly timeframe: string;
  readonly supportedExchanges: readonly ExchangeId[];
  readonly status: BotStatus;
  readonly createdAt: Date;
}

export interface BotWithSecret {
  readonly bot: HydratedDocument<Bot>;
  /** Shown to the admin exactly once - it is never recoverable after this response. */
  readonly webhookSecret: string;
}

/** The strategies of the platform: the admin creates and runs them, the user browses the active ones. */
export interface BotService {
  /** Creates a strategy as a draft and gives back its webhook secret, once. Its pair must be traded by the exchange. */
  create(input: CreateBotInput, adminId: string, meta: RequestMeta): Promise<BotWithSecret>;
  /** Every strategy, newest first - the admin's view. */
  listAdmin(): Promise<HydratedDocument<Bot>[]>;
  /** The strategies a user may browse: the active ones only. */
  listCatalog(): Promise<CatalogBot[]>;
  /** One strategy, whatever its status - the admin's view. */
  getAdmin(id: string): Promise<HydratedDocument<Bot>>;
  /** One strategy for a user; one that is not in the catalog reads like one that does not exist. */
  getCatalog(id: string): Promise<CatalogBot>;
  /** Edits the fields the admin sent; a retired strategy can no longer be edited. A new pair is checked with the exchange. */
  update(
    id: string,
    input: UpdateBotInput,
    adminId: string,
    meta: RequestMeta,
  ): Promise<HydratedDocument<Bot>>;
  /** Moves a strategy along the allowed status changes (a move to active checks the pair); switching it off also pauses the users' bots. */
  changeStatus(
    id: string,
    input: ChangeBotStatusInput,
    adminId: string,
    meta: RequestMeta,
  ): Promise<HydratedDocument<Bot>>;
  /** Gives the strategy a new webhook secret and gives it back, once. */
  rotateSecret(id: string, adminId: string, meta: RequestMeta): Promise<BotWithSecret>;
  /** Deletes a strategy that is still a draft. */
  remove(id: string, adminId: string, meta: RequestMeta): Promise<void>;
}

/** What `createBotService` is built from. */
export interface BotServiceDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly notifier: BotNotifier;
  /** The markets switched on for this deployment, asked whether a strategy's pair can be traded. */
  readonly markets: readonly SymbolMarket[];
}
