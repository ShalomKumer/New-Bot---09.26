import { createHash } from 'node:crypto';
import type { HydratedDocument } from 'mongoose';
import type { AuditAction, BotStatus, ExchangeId, ExchangeNetwork } from '@app/shared';
import type { RequestMeta } from '../auth/auth.types.js';
import type { AuditService } from '../audit/audit.service.js';
import { BotModel, type Bot } from '../bots/bot.model.js';
import { BOT_SUMMARY_FIELDS } from './connection.constants.js';
import { ConnectionModel, type Connection } from './connection.model.js';
import type {
  ConnectionAccountSummary,
  ConnectionBotSummary,
  ConnectionView,
} from './connection.types.js';

/**
 * An opaque tag of WHICH sub-account a bot runs on. It changes when the bot is moved and not when a
 * key is replaced. A page hands it back to say "this is the account I showed
 * the user", so a move confirmed on a stale screen is refused instead of leaving funds behind on an
 * account the user never saw. The exchange's own id is never sent; the tag is a plain hash of it
 * (with the bot's id and the exchange), so it is not secret from whoever holds the bot's id - an
 * exchange id is short and could be guessed back out of it. It is returned only to the bot's
 * owner, who can read that id in their own exchange account. If an exchange id ever becomes
 * sensitive, key this hash (HMAC) with a server secret - see docs/roadmap.md.
 */
export const accountTokenOf = ({
  _id,
  account,
}: Pick<HydratedDocument<Connection>, '_id' | 'account'>): string =>
  createHash('sha256')
    .update(`${_id.toString()}:${account.exchange}:${account.network}:${account.exchangeUid}`)
    .digest('hex')
    .slice(0, 32);

/** A lock that is still in the future: a signal is being executed. Missing, null or lapsed is free. */
export const isLocked = (lockUntil: Date | null | undefined, now: Date): boolean =>
  lockUntil !== null && lockUntil !== undefined && lockUntil > now;

/** The part of a bot a connection's view shows: a closed list of fields (see `ConnectionBotSummary`). */
export const toBotSummary = (
  bot: Pick<
    HydratedDocument<Bot>,
    '_id' | 'name' | 'symbol' | 'timeframe' | 'status' | 'supportedExchanges'
  >,
): ConnectionBotSummary => ({
  id: bot._id.toString(),
  name: bot.name,
  symbol: bot.symbol,
  timeframe: bot.timeframe,
  status: bot.status as BotStatus,
  supportedExchanges: [...bot.supportedExchanges] as ExchangeId[],
});

/** The part of the account its owner sees: a closed list of fields, never the keys (see `ConnectionAccountSummary`). */
export const toAccountSummary = (
  connection: HydratedDocument<Connection>,
): ConnectionAccountSummary => ({
  exchange: connection.account.exchange as ExchangeId,
  network: connection.account.network as ExchangeNetwork,
  label: connection.account.label,
  subAccountRef: connection.account.subAccountRef,
  isUsable: connection.account.isUsable,
  token: accountTokenOf(connection),
});

/** A connection as the API returns it: its stored link, its account summary and the summary of its bot. */
export const toView = (
  connection: HydratedDocument<Connection>,
  bots: ReadonlyMap<string, ConnectionBotSummary>,
): ConnectionView => ({
  ...connection.toJSON(),
  account: toAccountSummary(connection),
  bot: bots.get(connection.botId.toString()) ?? null,
});

/** One query for the bots behind any number of connections. */
export const loadBotSummaries = async (
  connections: readonly HydratedDocument<Connection>[],
): Promise<ReadonlyMap<string, ConnectionBotSummary>> => {
  const ids = [...new Set(connections.map((connection) => connection.botId.toString()))];
  const bots = await BotModel.find({ _id: { $in: ids } }).select(BOT_SUMMARY_FIELDS);
  return new Map(bots.map((bot) => [bot._id.toString(), toBotSummary(bot)]));
};

/** The view of one connection: loads its bot's summary and builds `ConnectionView`. */
export const viewOf = async (connection: HydratedDocument<Connection>): Promise<ConnectionView> =>
  toView(connection, await loadBotSummaries([connection]));

/**
 * Whether a bot already runs on this sub-account - this user's or anyone's. The account is the exchange, the network it is on and the
 * exchange's own id for it (the same number on the testnet and on the real exchange is two accounts). One rule for starting and for moving a bot.
 */
export const isSubAccountHeld = async (
  exchange: ExchangeId,
  network: ExchangeNetwork,
  exchangeUid: string,
): Promise<boolean> =>
  (await ConnectionModel.exists({
    'account.exchange': exchange,
    'account.network': network,
    'account.exchangeUid': exchangeUid,
  })) !== null;

/** Records why a request on a bot's account was refused, against the bot it was for. */
export const createFailureRecorder =
  (audit: AuditService) =>
  (
    action: AuditAction,
    current: HydratedDocument<Connection>,
    userId: string,
    meta: RequestMeta,
    exchange: ExchangeId,
  ) =>
  (reason: string): void =>
    audit.record({
      action,
      outcome: 'failure',
      actorUserId: userId,
      targetType: 'connection',
      targetId: current._id.toString(),
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { reason, exchange },
    });

/** What `createFailureRecorder` builds: given the request's facts, a function that records one refusal by its reason. */
export type FailureRecorder = ReturnType<typeof createFailureRecorder>;
