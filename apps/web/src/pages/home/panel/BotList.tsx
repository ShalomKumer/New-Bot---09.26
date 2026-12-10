import type { Connection } from '../../../api/botsClient.js';
import { BotCards } from './BotCards.js';
import { BotsTable } from './BotsTable.js';
import type { HomeNumbersLoad } from './useHomeNumbers.js';

/** The person's bots on the real exchange: a table from 720 px and cards below it - the same facts, and only one of the two is on the screen. */
export const BotList = ({
  connections,
  numbers,
}: {
  readonly connections: readonly Connection[];
  readonly numbers: HomeNumbersLoad;
}) => (
  <>
    <BotsTable connections={connections} numbers={numbers} />
    <BotCards connections={connections} numbers={numbers} />
  </>
);
