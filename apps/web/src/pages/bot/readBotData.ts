import type { BotsClient, Connection } from '../../api/botsClient.js';
import type { ExchangeOutageView, ExchangeStatusClient } from '../../api/exchangeStatusClient.js';
import type { HeldOrdersClient, HeldOrderView } from '../../api/heldOrdersClient.js';
import type { LastProposalView, ProposalsClient, ProposalView } from '../../api/proposalsClient.js';

/** What the bot's page holds once it has loaded. */
export interface BotData {
  readonly connection: Connection;
  /** The proposal that waits for the bot (at most one). */
  readonly proposal: ProposalView | null;
  /** The bot's orders that wait for their owner, the newest alert first. */
  readonly held: readonly HeldOrderView[];
  /** The last decision about a proposal of the past day. */
  readonly last: LastProposalView | null;
  /** Its exchange, when it is not working. */
  readonly outage: ExchangeOutageView | null;
}

export interface BotDataClients {
  readonly bots: BotsClient;
  readonly proposals: ProposalsClient;
  readonly heldOrders: HeldOrdersClient;
  readonly exchangeStatus: ExchangeStatusClient;
}

/**
 * The outage that touches this bot, or none. It only explains and closes what the API would refuse anyway, so a read that fails is "none": it
 * never keeps the page from showing, and a refusal still comes in words.
 */
export const readOutageOf = (
  client: ExchangeStatusClient,
  connectionId: string,
): Promise<ExchangeOutageView | null> =>
  client
    .outages()
    .then(
      (outages) => outages.find((outage) => outage.connectionIds.includes(connectionId)) ?? null,
    )
    .catch(() => null);

/**
 * Reads everything the page shows, together. What waits for a decision (the proposal and the held orders) fails the whole read when it cannot be
 * read: the page must never hide a decision that waits.
 */
export const readBotData = async (clients: BotDataClients, id: string): Promise<BotData> => {
  const [connection, waiting, last, held, outage] = await Promise.all([
    clients.bots.getConnection(id),
    clients.proposals.listWaiting(id),
    clients.proposals.last(id),
    clients.heldOrders.list(),
    readOutageOf(clients.exchangeStatus, id),
  ]);
  return {
    connection,
    proposal: waiting[0] ?? null,
    held: held.filter((order) => order.connectionId === id),
    last,
    outage,
  };
};
