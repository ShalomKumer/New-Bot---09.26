import type {
  BotStatus,
  ConnectionMode,
  ConnectionPauseReason,
  ConnectionStatus,
  ExchangeId,
  ExchangeNetwork,
  GuideImageContentType,
  GuideStep,
} from '@app/shared';

/** The catalog view ("אסטרטגיות"): what any signed-in user sees. Only active strategies. */
export interface CatalogBot {
  readonly id: string;
  readonly name: string;
  readonly shortDescription?: string;
  readonly description?: string;
  readonly symbol: string;
  readonly timeframe: string;
  readonly supportedExchanges: readonly ExchangeId[];
  readonly status: BotStatus;
  readonly createdAt: string;
}

/** The admin view: every status, plus fields a regular user never sees. */
export interface AdminBot extends CatalogBot {
  readonly key: string;
  readonly createdBy: string;
  readonly stats: {
    readonly totalSignals: number;
    readonly lastSignalAt?: string;
  };
  readonly updatedAt: string;
}

export interface CreateBotInput {
  readonly key: string;
  readonly name: string;
  readonly shortDescription?: string;
  readonly description?: string;
  readonly symbol: string;
  readonly timeframe: string;
  readonly supportedExchanges?: readonly ExchangeId[];
}

export interface UpdateBotInput {
  readonly name?: string;
  readonly shortDescription?: string;
  readonly description?: string;
  readonly symbol?: string;
  readonly timeframe?: string;
  readonly supportedExchanges?: readonly ExchangeId[];
}

/**
 * The strategy behind one of the caller's own bots. It is here because the catalog stops
 * listing a strategy an admin switched off, while its users still need its name and that
 * it is no longer active.
 */
export interface ConnectionBot {
  readonly id: string;
  readonly name: string;
  readonly symbol: string;
  readonly timeframe: string;
  readonly status: BotStatus;
  /** Which exchanges the strategy runs on - known here even when the catalog no longer lists it. */
  readonly supportedExchanges: readonly ExchangeId[];
}

/**
 * The exchange sub-account a bot runs on. It lives inside the bot: there is no account without one,
 * and deleting the bot deletes it. The keys and the exchange's own id for it are never sent here.
 */
export interface ConnectionAccount {
  readonly exchange: ExchangeId;
  readonly label: string;
  readonly subAccountRef: string;
  readonly isUsable: boolean;
  /** The market the bot is on: play money (`testnet`) or the real exchange (`mainnet`). Never changes for a bot. */
  readonly network: ExchangeNetwork;
  /**
   * An opaque tag of which sub-account this is. It changes when the bot is moved, not when a key is
   * replaced or the account renamed, and is handed back with a move to say which account was shown.
   */
  readonly token: string;
}

/** A user's bot: one strategy running on one of their exchange sub-accounts. */
export interface Connection {
  readonly id: string;
  readonly userId: string;
  readonly botId: string;
  readonly bot: ConnectionBot | null;
  readonly account: ConnectionAccount;
  readonly status: ConnectionStatus;
  /** How it trades; absent on a bot made before the choice existed (those are deleted, docs/engine.md). The pages that show it come with `feature/web-manual-mode`. */
  readonly mode?: ConnectionMode;
  /** Present when the system, not the owner, paused it (the strategy was switched off). */
  readonly pauseReason?: ConnectionPauseReason;
  readonly disabledReason?: string;
  readonly lastTradeAt?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * What a person types to prove they are at the keyboard, for everything that puts a real key or a real account on a bot of the real
 * exchange: the password and a two-factor code. It travels in the same request as the key and is never kept.
 */
export interface RealMoneyProofInput {
  readonly currentPassword: string;
  readonly twoFactorCode: string;
}

/** Starting a bot: the strategy, and the sub-account it runs on with its key. One request. */
export interface CreateConnectionInput {
  readonly botId: string;
  readonly exchange: ExchangeId;
  readonly label: string;
  readonly subAccountRef: string;
  readonly apiKey: string;
  readonly apiSecret: string;
  /** The version of the risk disclosure that was on screen when the box for this bot was ticked. */
  readonly riskAccepted: string;
  /** How the bot trades: chosen by the person, never preselected, and never absent. */
  readonly mode: ConnectionMode;
  /** The market: left out for play money. `mainnet` (the real exchange) needs the proof below, and the testnet refuses it. */
  readonly network?: ExchangeNetwork;
  readonly currentPassword?: string;
  readonly twoFactorCode?: string;
}

/**
 * Changing how a bot trades. To `manual` is one press. To `auto` the person proves who they are again: the password, and the code of
 * two-factor when the account has it.
 */
export type ChangeConnectionModeInput =
  | { readonly mode: 'manual' }
  | {
      readonly mode: 'auto';
      readonly currentPassword: string;
      readonly twoFactorCode?: string;
    };

/**
 * A new key for the sub-account a bot already runs on. Nothing else travels with it: the exchange
 * is the bot's own, and which sub-account the key belongs to is read from the exchange.
 */
export interface ReplaceConnectionKeyInput {
  readonly apiKey: string;
  readonly apiSecret: string;
  /** Only for a bot of the real exchange: the password and a code, in this request. */
  readonly currentPassword?: string;
  readonly twoFactorCode?: string;
}

/**
 * Asking whether a key could become a bot's new account. The exchange it is for travels with it
 * (it may be another exchange than the bot's own); nothing is saved by asking.
 */
export interface CheckConnectionAccountInput {
  readonly exchange: ExchangeId;
  readonly apiKey: string;
  readonly apiSecret: string;
}

/** Moving a bot to another sub-account, on this exchange or another: the whole new account, key included. */
export interface SwitchConnectionAccountInput extends CheckConnectionAccountInput {
  readonly label: string;
  readonly subAccountRef: string;
  /** The `token` of the account the user was shown: the move is refused if the bot is elsewhere by now. */
  readonly expectedAccount: string;
  /** Only for a bot of the real exchange: the password and a code, in this request. */
  readonly currentPassword?: string;
  readonly twoFactorCode?: string;
}

/** The connection guide of one exchange. `version` 0 means nobody has written it yet. */
export interface Guide {
  readonly exchange: ExchangeId;
  readonly steps: readonly GuideStep[];
  readonly version: number;
  readonly updatedAt: string | null;
}

export interface UploadedGuideImage {
  readonly id: string;
  readonly contentType: GuideImageContentType;
  readonly size: number;
}

/** The time frames the operator's select offers, longest first. `isDefault` is true while nobody has saved a list. */
export interface TimeframeList {
  readonly timeframes: readonly string[];
  readonly updatedAt: string | null;
  readonly isDefault: boolean;
}
