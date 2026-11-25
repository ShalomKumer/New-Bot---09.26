import type { HydratedDocument } from 'mongoose';
import type { BotStatus, ExchangeId, ExchangeNetwork } from '@app/shared';
import type { RequestMeta } from '../auth/auth.types.js';
import type { Connection } from './connection.model.js';
import type {
  ChangeConnectionModeInput,
  ChangeConnectionStatusInput,
  CheckConnectionAccountInput,
  CreateConnectionInput,
  ReplaceConnectionKeyInput,
  SwitchConnectionAccountInput,
} from './connection.schemas.js';

/**
 * What a user may know about the bot behind their own connection. It exists so
 * "my bots" can name the strategy - and say it was switched off - even after the
 * strategy left the catalog, and so the page that moves a bot knows which exchanges it may offer
 * without asking the catalog (which lists active strategies only). A closed list of fields: never
 * the key, the webhook secret, or who created it.
 */
export interface ConnectionBotSummary {
  readonly id: string;
  readonly name: string;
  readonly symbol: string;
  readonly timeframe: string;
  readonly status: BotStatus;
  readonly supportedExchanges: readonly ExchangeId[];
}

/**
 * What the owner sees of the sub-account their bot runs on. A closed list of fields: never the
 * keys, and never the exchange's own id for the account - nothing in the product shows it.
 */
export interface ConnectionAccountSummary {
  readonly exchange: ExchangeId;
  /** The market the account is on: the play-money testnet or the real exchange. It never changes for a bot. */
  readonly network: ExchangeNetwork;
  readonly label: string;
  readonly subAccountRef: string;
  readonly isUsable: boolean;
  /** Which sub-account this is, as an opaque tag - see `createAccountTagger`. */
  readonly token: string;
}

/** A connection as the API returns it: the stored link plus its bot's and its account's summary. */
export type ConnectionView = Omit<ReturnType<HydratedDocument<Connection>['toJSON']>, 'account'> & {
  readonly account: ConnectionAccountSummary;
  readonly bot: ConnectionBotSummary | null;
};

/** A user's bots: each one is a connection between the user, a strategy and the user's own exchange sub-account. */
export interface ConnectionService {
  /** Starts a bot: checks the key at the exchange, records the risk acceptance, then writes the bot and its account in one write. */
  create(input: CreateConnectionInput, userId: string, meta: RequestMeta): Promise<ConnectionView>;
  /** The user's bots, newest first. */
  list(userId: string): Promise<ConnectionView[]>;
  /** One of the user's bots; someone else's reads exactly like one that does not exist. */
  get(id: string, userId: string): Promise<ConnectionView>;
  /** Replaces the key of the account the bot already runs on; a key of another sub-account is refused. */
  replaceKey(
    id: string,
    input: ReplaceConnectionKeyInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<ConnectionView>;
  /** Whether a key could become the bot's new account. Writes nothing. */
  checkAccount(
    id: string,
    input: CheckConnectionAccountInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<void>;
  /** Moves the bot to another sub-account, on this exchange or another, in one atomic write. */
  switchAccount(
    id: string,
    input: SwitchConnectionAccountInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<ConnectionView>;
  /** Pauses or turns the bot on; turning on is held to the rules of starting one. */
  changeStatus(
    id: string,
    input: ChangeConnectionStatusInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<ConnectionView>;
  /**
   * Changes how the bot trades. To `auto` asks the password and the code (when two-factor is on), claimed on the locks before they are
   * looked at; every change is written to the security log before it is made.
   */
  changeMode(
    id: string,
    input: ChangeConnectionModeInput,
    userId: string,
    meta: RequestMeta,
  ): Promise<ConnectionView>;
  /** Deletes the bot with its account and keys, which frees the sub-account. */
  remove(id: string, userId: string, meta: RequestMeta): Promise<void>;
}
