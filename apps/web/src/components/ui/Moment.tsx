import { formatDateTime } from '../../lib/dateTime.js';

/**
 * A moment, as its own piece of text for the bidirectional algorithm: written next to a Latin word
 * ("Binance · 14 באוק׳ ...") the day would otherwise join the word and the date would come apart.
 */
export const Moment = ({ iso }: { readonly iso: string }) => (
  <time dateTime={iso}>
    <bdi>{formatDateTime(iso)}</bdi>
  </time>
);
