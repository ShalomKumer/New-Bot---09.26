import type { Connection } from '../../api/botsClient.js';
import { keyCameBack, strategyCameBack } from '../../lib/bots/botState.js';
import { KEY_BACK_NOTE, STRATEGY_BACK_NOTE } from './botNotes.js';

/**
 * The one sentence of good news a bot's card and page can carry when nothing holds the switch: a strategy that is back, or a key the exchange
 * accepts again - in both the system had stopped the bot and it stays off until its owner turns it on. `null` when there is nothing to say.
 */
export const infoNoteOf = (connection: Connection): string | null => {
  if (strategyCameBack(connection)) return STRATEGY_BACK_NOTE;
  if (keyCameBack(connection)) return KEY_BACK_NOTE;
  return null;
};
