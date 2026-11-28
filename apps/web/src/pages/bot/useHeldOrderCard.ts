import { ApiError } from '../../api/http.js';
import type { HeldOrderView } from '../../api/heldOrdersClient.js';
import { useHeldOrdersClient } from '../../contexts/HeldOrdersClientContext.js';
import { DISMISS_FAILED_PREFIX, RESUME_FAILED_PREFIX } from '../../lib/bots/heldOrderWords.js';
import { useCardDecision } from './useCardDecision.js';

export type HeldDecision = 'resume' | 'dismiss';

export interface UseHeldOrderCardInput {
  readonly order: HeldOrderView;
  readonly onDecided: (decision: HeldDecision) => void;
  /** The order is not what the page showed (decided elsewhere, closed by a newer signal, its bot cannot trade it). */
  readonly onStale: (words: string) => void;
  /** The API said the exchange is not answering: the page reads which exchange is not working. */
  readonly onExchangeSilent: () => void;
}

/** The refusals that say "this is no longer how it was", besides an order that is not found at all. */
const STALE_CODES: ReadonlySet<string> = new Set([
  'HELD_ORDER_NOT_WAITING',
  'HELD_ORDER_NOT_TRADABLE',
  'HELD_ORDER_SUPERSEDED',
]);

const isStale = (failure: unknown): boolean =>
  failure instanceof ApiError && (failure.status === 404 || STALE_CODES.has(failure.code));

/** The two decisions of an order that waits: send it now (the filled button) or give it up. How they are sent and refused is `useCardDecision`. */
export const useHeldOrderCard = ({
  order,
  onDecided,
  onStale,
  onExchangeSilent,
}: UseHeldOrderCardInput) => {
  const client = useHeldOrdersClient();
  const card = useCardDecision<HeldDecision>({
    primary: 'resume',
    send: (decision) =>
      decision === 'resume' ? client.resume(order.id) : client.dismiss(order.id),
    failedPrefix: { resume: RESUME_FAILED_PREFIX, dismiss: DISMISS_FAILED_PREFIX },
    isStale,
    onDecided,
    onStale,
    onRefused: (failure) => {
      if (failure instanceof ApiError && failure.code === 'EXCHANGE_NOT_ANSWERING') {
        onExchangeSilent();
      }
    },
  });

  return {
    sending: card.sending,
    error: card.error,
    sendButton: card.primaryButton,
    dismissButton: card.secondaryButton,
    send: () => card.decide('resume'),
    dismiss: () => card.decide('dismiss'),
  };
};
