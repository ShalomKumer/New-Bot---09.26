import type { Connection } from '../../../api/botsClient.js';
import { PanelBotRow } from './PanelBotRow.js';

/** The person's bots as the rows of one card: the same shape for one bot and for twenty, and the same on a phone (the rows stack). */
export const BotList = ({ connections }: { readonly connections: readonly Connection[] }) => (
  <ul
    role="list"
    className="overflow-hidden rounded-card border border-line bg-surface shadow-(--sh-card)"
  >
    {connections.map((connection) => (
      <PanelBotRow key={connection.id} connection={connection} />
    ))}
  </ul>
);
