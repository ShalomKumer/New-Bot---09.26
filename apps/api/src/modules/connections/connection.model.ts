import { model, Schema, Types, type InferSchemaType, type Model } from 'mongoose';
import {
  connectionModeSchema,
  connectionPauseReasonSchema,
  connectionStatusSchema,
  DEFAULT_EXCHANGE_NETWORK,
  exchangeIdSchema,
  exchangeNetworkSchema,
} from '@app/shared';
import { encryptedSecretSchema } from '../../platform/db/encrypted-secret-schema.js';

/** The longest exchange account id we store; the service refuses an adapter's id above this. */
export const EXCHANGE_UID_MAX_LENGTH = 64;

/** The exchange sub-account a bot runs on, with its API credentials. Only ever inside a bot. */
const exchangeAccountSchema = new Schema(
  {
    exchange: { type: String, required: true, enum: exchangeIdSchema.options },

    /**
     * Which market the account is on: the play-money testnet or the real exchange. Part of the sub-account's identity (the unique index
     * below), so a testnet account and a real one that share a number are two accounts. A bot never changes it: only starting a bot names it.
     * The default is what a row from before this field existed means, and `db:indexes` writes it into those rows (`backfill-network.ts`):
     * an index sees what is stored, never a default.
     */
    network: {
      type: String,
      required: true,
      enum: exchangeNetworkSchema.options,
      default: DEFAULT_EXCHANGE_NETWORK,
    },

    /** What the user calls it, e.g. "BTC bot sub-account". */
    label: { type: String, required: true, trim: true, maxlength: 80 },

    /**
     * What the user calls the sub-account on the exchange (its name or email, as they typed it).
     * A label only: nothing is decided from it - `exchangeUid` is the identity.
     */
    subAccountRef: { type: String, required: true, trim: true, maxlength: 200 },

    /**
     * The exchange's own id for the account the key belongs to (Binance: `uid`), read from the
     * exchange when the key was verified - never typed by the user. This is what makes a
     * sub-account unique across the whole site: `subAccountRef` is free text and could be
     * spelled differently each time.
     */
    exchangeUid: { type: String, required: true, trim: true, maxlength: EXCHANGE_UID_MAX_LENGTH },

    /**
     * `select: false`: loading a bot for display must never pull the secrets into memory. They
     * are read explicitly, only by the worker, only at the moment an order is placed.
     */
    apiKeyEncrypted: { type: encryptedSecretSchema, required: true, select: false },
    apiSecretEncrypted: { type: encryptedSecretSchema, required: true, select: false },

    /**
     * Recorded when the key is verified. `canWithdraw` must be false - we refuse any key that can
     * move funds out.
     */
    permissions: {
      canTrade: { type: Boolean, required: true, default: false },
      canWithdraw: { type: Boolean, required: true, default: false },
      verifiedAt: { type: Date },
    },

    /** Set false when the exchange starts rejecting the key, so we stop retrying. */
    isUsable: { type: Boolean, required: true, default: true },
    lastVerifiedAt: { type: Date },
    lastErrorAt: { type: Date },
    /**
     * When the account monitor last took this bot to ask the exchange whether its key still works (docs/engine.md, "The account
     * monitor"). Written when the check is claimed, so two workers never check one bot at once; a bot with none is due at once.
     */
    lastCheckedAt: { type: Date },

    /**
     * What the balance reader last read from the exchange (docs/engine.md, ADR-13): the free amount of the coin this bot buys with, and the
     * time of the REQUEST that read it (never of the answer, so a trade between the two cannot make an old number look fresh). Inside
     * `account` on purpose: moving the bot to another sub-account writes the whole `account` (`switch-account.ts`), which takes this reading
     * of the old one with it. Absent until the first reading: "never read", which is not "0".
     */
    balance: {
      type: new Schema(
        {
          asset: { type: String, required: true, match: /^[A-Z0-9]{1,20}$/ },
          free: { type: String, required: true, maxlength: 80 },
          readAt: { type: Date, required: true },
        },
        { _id: false },
      ),
    },
    /** When the next reading is due. The reader's claim moves it ahead by a short lease; a finished order sets it to now; a missing one is due at once. */
    balanceDueAt: { type: Date },
    /** When the reader last took this bot: the budget of readings a minute is counted from these stamps, so a restart or a second worker cannot double it. */
    balanceClaimedAt: { type: Date },
    /** When a reading last failed. Cleared by the next one that succeeds; a reading that is older than this is shown as possibly out of date. */
    balanceFailedAt: { type: Date },
  },
  { _id: false },
);

/**
 * A user's bot: one strategy running on one exchange sub-account. This is what makes someone a
 * subscriber: when a signal arrives, we fan out across the active connections of that strategy.
 *
 * The sub-account lives inside the bot, not beside it. There is no account without a bot, so
 * starting a bot is one write, deleting it takes its keys with it in the same write, and nothing
 * can be left behind half-done (see docs/bots-connections.md).
 */
const connectionSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },
    botId: { type: Types.ObjectId, ref: 'Bot', required: true, index: true },

    account: { type: exchangeAccountSchema, required: true },

    status: {
      type: String,
      required: true,
      enum: connectionStatusSchema.options,
      default: 'active',
    },

    /**
     * How the bot trades: `auto` (an order for every signal) or `manual` (the owner approves). Optional, with NO default: the
     * worker trades only `auto`, so a bot with no mode is never traded (docs/engine.md, decision 5). Branch 4 makes the owner choose it.
     */
    mode: { type: String, enum: connectionModeSchema.options },

    /** Why we disabled it, when we did so automatically (bad key, no balance). */
    disabledReason: { type: String, maxlength: 300 },

    /** Set when the system (not the owner) paused it; cleared the moment the owner changes it. */
    pauseReason: { type: String, enum: connectionPauseReasonSchema.options },

    lastTradeAt: { type: Date },

    /**
     * Held by the worker while it works on this bot's order, with an expiry so a worker that dies cannot hold it forever. It is
     * written with the DATABASE's clock (`modules/engine/execution/bot-lock.ts`); moving the bot to another account is refused
     * while it is in the future, so an order never lands on an account the user just left.
     */
    signalLockUntil: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret['__v'];
        // The worker's business, not a client's.
        delete ret['signalLockUntil'];
        const account = ret['account'];
        if (typeof account === 'object' && account !== null) {
          const fields = account as Record<string, unknown>;
          delete fields['apiKeyEncrypted'];
          delete fields['apiSecretEncrypted'];
          // Not for clients: nothing in the product shows it.
          delete fields['exchangeUid'];
          // The balance has one road to a client, the bot's numbers (`modules/bot-numbers`), which says how old it is; the reader's stamps are the worker's.
          delete fields['balance'];
          delete fields['balanceDueAt'];
          delete fields['balanceClaimedAt'];
          delete fields['balanceFailedAt'];
        }
        return ret;
      },
    },
  },
);

// A user runs a strategy once: subscribing twice would double every trade.
connectionSchema.index({ userId: 1, botId: 1 }, { unique: true });

/**
 * THE rule that makes "trade 100% of the balance" safe.
 *
 * A sub-account runs exactly one bot - by one user or two. It is identified by the exchange's own
 * id for it (on the network it is on: the testnet and the real exchange are two worlds whose numbers can meet), so retyping
 * the reference does not get around this. Two bots on one sub-account would
 * each try to spend the whole balance, and one of them would silently fail or partially fill.
 * Enforced by the database, not by application code, so no code path can ever bypass it.
 */
connectionSchema.index(
  { 'account.exchange': 1, 'account.network': 1, 'account.exchangeUid': 1 },
  { unique: true },
);

// The account monitor's two questions: which bot is due for a check (the oldest check first), and how many were taken in the last minute.
connectionSchema.index({ 'account.lastCheckedAt': 1 });

// The balance reader's two questions, the same two: which bot is due (the oldest due first), and how many were taken in the last minute.
connectionSchema.index({ 'account.balanceDueAt': 1 });
connectionSchema.index({ 'account.balanceClaimedAt': 1 });

const WITHDRAWAL_REFUSED = 'Refusing to store an API key that has withdrawal permission';

connectionSchema.pre('validate', function preValidate() {
  if (this.account?.permissions?.canWithdraw === true) {
    // The single most important money-safety rule in the platform.
    throw new Error(WITHDRAWAL_REFUSED);
  }
});

/**
 * Every field an update writes, however it spells that: Mongoose accepts plain top-level fields
 * (it wraps them in a `$set` itself, after the hooks have run) as well as `$set` and `$setOnInsert`.
 */
const fieldsWrittenBy = (update: unknown): Record<string, unknown> => {
  if (typeof update !== 'object' || update === null || Array.isArray(update)) return {};
  const { $set, $setOnInsert, ...plain } = update as Record<string, unknown>;
  const operators = [$setOnInsert, $set].filter(
    (fields): fields is Record<string, unknown> => typeof fields === 'object' && fields !== null,
  );
  return Object.assign({}, plain, ...operators);
};

/** The permissions an update writes, whichever way it names them. */
const permissionsWrittenBy = (update: unknown): unknown[] => {
  const fields = fieldsWrittenBy(update);
  const account = fields['account'];
  return [
    ...('account.permissions.canWithdraw' in fields
      ? [{ canWithdraw: fields['account.permissions.canWithdraw'] }]
      : []),
    ...('account.permissions' in fields ? [fields['account.permissions']] : []),
    ...(typeof account === 'object' && account !== null
      ? [(account as { permissions?: unknown }).permissions]
      : []),
  ];
};

/**
 * `pre('validate')` does not run for updates, and the sub-account is rewritten by updates (a
 * replaced key today, a moved bot later). So the same rule here: an update that writes permissions
 * must say, in so many words, that the key cannot withdraw. It covers `findOneAndUpdate`,
 * `updateOne` and `updateMany` with plain, `$set` and `$setOnInsert` fields; replacing a whole
 * document, `bulkWrite` and aggregation-pipeline updates are not seen here, so they must not be
 * used on a connection's account.
 */
connectionSchema.pre(['findOneAndUpdate', 'updateOne', 'updateMany'], function preUpdate() {
  const refused = permissionsWrittenBy(this.getUpdate()).some(
    (permissions) =>
      typeof permissions !== 'object' ||
      permissions === null ||
      (permissions as { canWithdraw?: unknown }).canWithdraw !== false,
  );
  if (refused) throw new Error(WITHDRAWAL_REFUSED);
});

export type Connection = InferSchemaType<typeof connectionSchema>;
export const ConnectionModel: Model<Connection> = model<Connection>('Connection', connectionSchema);
