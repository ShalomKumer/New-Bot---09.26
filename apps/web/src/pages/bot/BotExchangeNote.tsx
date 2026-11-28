import { EXCHANGE_NAMES, type ConnectionMode } from '@app/shared';
import type { ExchangeOutageView } from '../../api/exchangeStatusClient.js';
import { AlertTriangleIcon } from '../../dna/icons/icons.js';
import { Moment } from '../../dna/ui/Moment.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import {
  AFTER_RETURN_AUTO,
  AFTER_RETURN_MANUAL,
  DELIVERY_WORDS,
  FROM_ALERT_OF,
  OUTAGE_SINCE,
  OUTAGE_STILL_CHECKING,
  OUTAGE_TROUBLE,
  RECOVERING_REST,
  RECOVERING_START,
} from '../../lib/bots/outageWords.js';
import { SIDE_WORDS } from '../../lib/bots/proposalWords.js';

export interface BotExchangeNoteProps {
  readonly outage: ExchangeOutageView;
  readonly connectionId: string;
  readonly mode: ConnectionMode | undefined;
  /** A bot that does not run sends nothing when the connection comes back: what would happen then is not said. */
  readonly running: boolean;
}

/**
 * What the bot's page says while its exchange is not working: since when, the bot's orders that wait for it (each as unsent, or as sent with no
 * answer yet), that the connection keeps being checked, and what happens when it comes back, by how the bot trades. While it is coming back,
 * it says only that. Moments are printed, never counted down. Nothing here is a switch.
 */
export const BotExchangeNote = ({ outage, connectionId, mode, running }: BotExchangeNoteProps) => {
  const exchange = <bdi>{EXCHANGE_NAMES[outage.exchange]}</bdi>;
  const orders = outage.orders.filter((order) => order.connectionId === connectionId);

  return (
    <Alert tone="info" silent icon={AlertTriangleIcon}>
      {outage.state === 'recovering' ? (
        <p>
          {RECOVERING_START} {exchange} {RECOVERING_REST}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <p>
            {OUTAGE_TROUBLE} {exchange} {OUTAGE_SINCE} <Moment iso={outage.since} />.
          </p>
          {orders.length > 0 && (
            <ul role="list" className="flex flex-col gap-1">
              {orders.map((order) => (
                <li key={`${order.signalReceivedAt}-${order.side}`}>
                  {SIDE_WORDS[order.side]} <bdi>{order.symbol}</bdi> {FROM_ALERT_OF}{' '}
                  <Moment iso={order.signalReceivedAt} />: {DELIVERY_WORDS[order.delivery]}
                </li>
              ))}
            </ul>
          )}
          <p>{OUTAGE_STILL_CHECKING}</p>
          {running && mode !== undefined && (
            <p>{mode === 'auto' ? AFTER_RETURN_AUTO : AFTER_RETURN_MANUAL}</p>
          )}
        </div>
      )}
    </Alert>
  );
};
