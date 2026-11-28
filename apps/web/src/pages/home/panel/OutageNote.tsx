import { EXCHANGE_NAMES } from '@app/shared';
import type { ExchangeOutageView } from '../../../api/exchangeStatusClient.js';
import { Moment } from '../../../dna/ui/Moment.js';
import {
  ordersWaitingFor,
  OUTAGE_SINCE,
  OUTAGE_STILL_CHECKING,
  OUTAGE_TROUBLE,
  RECOVERING_REST,
  RECOVERING_START,
} from '../../../lib/bots/outageWords.js';

/** The words of the home's note about one exchange that is not working: since when and how many of the person's orders wait for it. */
export const OutageNote = ({ outage }: { readonly outage: ExchangeOutageView }) => {
  const exchange = <bdi>{EXCHANGE_NAMES[outage.exchange]}</bdi>;
  if (outage.state === 'recovering') {
    return (
      <>
        {RECOVERING_START} {exchange} {RECOVERING_REST}
      </>
    );
  }
  return (
    <>
      {OUTAGE_TROUBLE} {exchange} {OUTAGE_SINCE} <Moment iso={outage.since} />.{' '}
      {outage.orders.length > 0 && `${ordersWaitingFor(outage.orders.length)} `}
      {OUTAGE_STILL_CHECKING}
    </>
  );
};
