import { findOneOrThrow } from '../../../platform/db/find-or-throw.js';
import { NOT_FOUND_MESSAGE } from '../connection.constants.js';
import { loadBotSummaries, toView, viewOf } from '../connection.helpers.js';
import { ConnectionModel } from '../connection.model.js';
import type { AccountTagger } from '../connection.tag.js';
import type { ConnectionService } from '../connection.types.js';

/** The user's bots, newest first, with one query for the bots behind all of them. */
export const createListConnections =
  (tagOf: AccountTagger): ConnectionService['list'] =>
  async (userId) => {
    const connections = await ConnectionModel.find({ userId }).sort({ createdAt: -1 });
    const bots = await loadBotSummaries(connections);
    return connections.map((connection) => toView(connection, bots, tagOf));
  };

/** One of the user's bots; someone else's reads exactly like one that does not exist. */
export const createGetConnection =
  (tagOf: AccountTagger): ConnectionService['get'] =>
  async (id, userId) => {
    const connection = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
    return viewOf(connection, tagOf);
  };
