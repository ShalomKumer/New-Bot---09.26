import { useEffect, useRef, useState } from 'react';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';

export interface UseCardDecisionInput<D extends string> {
  /** The decision of the card's filled button; the other one is the outline button. */
  readonly primary: D;
  /** Sends a decision to the API. */
  readonly send: (decision: D) => Promise<unknown>;
  /** The words before the reason of a refusal, for each decision. */
  readonly failedPrefix: Readonly<Record<D, string>>;
  /** Whether a refusal says "this is no longer how it was": the page reads again, and the words are said once more. */
  readonly isStale: (failure: unknown) => boolean;
  /** The decision was made and the API answered: the page reads what became of it. */
  readonly onDecided: (decision: D) => void;
  /** Told the words of the refusal, which the page keeps if the card goes. */
  readonly onStale: (words: string) => void;
  /** Any refusal, for what the page may need to read again (the state of the exchange, say). */
  readonly onRefused?: ((failure: unknown) => void) | undefined;
}

/**
 * The two decisions of a card that waits for one. Pressed twice - even twice in one tick, before a render could show the first as sending - it
 * is ONE request: a ref guards it, not only the state. A refusal is said in words chosen from its code, in an alert beside the buttons, with
 * the focus back on the button that was pressed (the thing still waits unless the API said otherwise). Nothing here calls the exchange.
 */
export const useCardDecision = <D extends string>({
  primary,
  send,
  failedPrefix,
  isStale,
  onDecided,
  onStale,
  onRefused,
}: UseCardDecisionInput<D>) => {
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const announce = useAnnounce();
  const [sending, setSending] = useState<D | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const primaryButton = useRef<HTMLButtonElement>(null);
  const secondaryButton = useRef<HTMLButtonElement>(null);
  const [refused, setRefused] = useState<{ readonly of: D; readonly count: number } | null>(null);

  // The focus goes back to the button that was pressed once the alert is on the page.
  useEffect(() => {
    if (refused === null) return;
    (refused.of === primary ? primaryButton : secondaryButton).current?.focus();
  }, [refused, primary]);

  const decide = async (decision: D) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(decision);
    setError(null);
    try {
      await send(decision);
      onDecided(decision);
    } catch (failure) {
      if (!redirectOnUnverified(failure)) {
        const words = `${failedPrefix[decision]}${describeError(failure)}`;
        setError(words);
        setRefused((current) => ({ of: decision, count: (current?.count ?? 0) + 1 }));
        onRefused?.(failure);
        if (isStale(failure)) {
          // The card may be gone in a moment: a screen reader hears the words once more from the announcer.
          announce(words);
          onStale(words);
        }
      }
    } finally {
      inFlight.current = false;
      setSending(null);
    }
  };

  return { sending, error, primaryButton, secondaryButton, decide };
};
