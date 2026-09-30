import { ConnectionModel } from './connection.model.js';

/**
 * Stops every running bot on a strategy and marks WHY, so the owner can be told and
 * must turn it back on themselves. Used when an admin switches the strategy off - and
 * again when it is switched back on, as a net for any bot a failed first pass left
 * `active`: no bot is ever running right after a strategy (re)starts.
 *
 * Bots the owner already paused are left alone (no reason is written over theirs).
 * Returns how many bots this stopped.
 */
export const pauseActiveConnectionsOfBot = async (botId: string): Promise<number> => {
  const result = await ConnectionModel.updateMany(
    { botId, status: 'active' },
    { $set: { status: 'paused', pauseReason: 'strategy_deactivated' } },
  );
  return result.modifiedCount;
};
