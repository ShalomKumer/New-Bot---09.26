import { useCallback, useEffect, useRef, useState } from 'react';
import type { BotCheckAction } from '@app/shared';
import { BotCheckUnreachableError } from '../../api/botCheckErrors.js';
import { useBotCheckClient } from '../../contexts/BotCheckClientContext.js';
import { useTheme } from '../../contexts/ThemeContext.js';
import { FLEXIBLE_MIN_WIDTH, loadTurnstile, type TurnstileApi } from './turnstile.js';

/** How long a send waits for the proof before the page says that the check could not run. */
export const PROOF_WAIT_MS = 20_000;

/**
 * Where the check stands on this page:
 * - `idle`: no place for the widget is on the screen yet, so nothing was asked and no script was loaded;
 * - `asking`: the site's public key is being asked of the API;
 * - `loading`: the key says the check is on; Cloudflare's script or the visitor's proof is on its way;
 * - `ready`: a proof is in hand;
 * - `off`: the key is null (a development machine): the form is sent as it always was;
 * - `failed`: the key, the script or the widget gave up.
 */
export type BotCheckStatus = 'idle' | 'asking' | 'loading' | 'ready' | 'off' | 'failed';

type Proof =
  | { readonly kind: 'off' }
  | { readonly kind: 'token'; readonly token: string }
  | { readonly kind: 'failed' };

/** What a public form's page holds of the check: where the widget is drawn, whether to say so, and the one way to send. */
export interface BotCheckControl {
  /** Handed to the element the widget is drawn in. Nothing is asked or loaded until an element is on the screen. */
  readonly attach: (element: HTMLElement | null) => void;
  /** The check is on for this site: the notice under the form shows. */
  readonly visible: boolean;
  /** The visitor has something to do in the widget (a box to tick): the page says so, in words. */
  readonly needsAction: boolean;
  /**
   * Runs `send` with a proof of this form, and asks for a new one afterwards - a proof is good once, whatever the answer was. With the
   * check off `send` gets no proof. Throws `BotCheckUnreachableError`, and sends nothing, when no proof can be had in time.
   */
  readonly withProof: <T>(send: (proof: string | undefined) => Promise<T>) => Promise<T>;
}

/**
 * The bot check of one public form (docs/bot-check.md). Cloudflare's script is loaded when the form's place is on the screen - never
 * before, and never on a page without a public form. A proof is made in the background while the person fills the form; a send waits for it.
 */
export const useBotCheck = (action: BotCheckAction): BotCheckControl => {
  const client = useBotCheckClient();
  const { theme } = useTheme();
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [status, setStatus] = useState<BotCheckStatus>('idle');
  const [needsAction, setNeedsAction] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const needsActionRef = useRef(false);
  const statusRef = useRef<BotCheckStatus>('idle');
  const tokenRef = useRef<string | null>(null);
  const widgetRef = useRef<{ readonly api: TurnstileApi; readonly id: string } | null>(null);
  const waitersRef = useRef<Array<(proof: Proof) => void>>([]);
  /** The key as the API said it, kept for this page so a form that is drawn again does not ask again. `undefined`: not asked. */
  const siteKeyRef = useRef<string | null | undefined>(undefined);

  const settle = useCallback((next: BotCheckStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  /** Whether the visitor has a box to tick, kept where a waiting send can read it as well as the page. */
  const askForAction = useCallback((on: boolean) => {
    needsActionRef.current = on;
    setNeedsAction(on);
  }, []);

  /** Gives every send that is waiting its answer. */
  const release = useCallback((proof: Proof) => {
    const waiting = waitersRef.current;
    waitersRef.current = [];
    for (const resolve of waiting) resolve(proof);
  }, []);

  useEffect(() => {
    if (element === null) return undefined;
    let cancelled = false;
    let drawn: { readonly api: TurnstileApi; readonly id: string } | null = null;

    const fail = () => {
      if (cancelled) return;
      tokenRef.current = null;
      settle('failed');
      release({ kind: 'failed' });
    };

    const start = async () => {
      let siteKey = siteKeyRef.current;
      if (siteKey === undefined) {
        settle('asking');
        try {
          siteKey = await client.siteKey();
        } catch {
          fail();
          return;
        }
        if (cancelled) return;
        siteKeyRef.current = siteKey;
      }
      if (siteKey === null) {
        settle('off');
        release({ kind: 'off' });
        return;
      }

      settle('loading');
      let api: TurnstileApi;
      try {
        api = await loadTurnstile();
      } catch {
        fail();
        return;
      }
      if (cancelled) return;

      let id: string | undefined;
      try {
        id = api.render(element, {
          sitekey: siteKey,
          action,
          theme,
          language: 'he',
          size: element.clientWidth >= FLEXIBLE_MIN_WIDTH ? 'flexible' : 'compact',
          appearance: 'interaction-only',
          callback: (token) => {
            if (cancelled) return;
            tokenRef.current = token;
            askForAction(false);
            settle('ready');
            release({ kind: 'token', token });
          },
          'error-callback': () => {
            fail();
            // Cloudflare tries again by itself; a proof that comes later turns the page back to `ready`.
            return true;
          },
          'expired-callback': () => {
            // A proof lives five minutes; the widget makes a new one by itself.
            tokenRef.current = null;
            if (!cancelled) settle('loading');
          },
          'timeout-callback': () => {
            tokenRef.current = null;
          },
          'unsupported-callback': fail,
          'before-interactive-callback': () => {
            if (!cancelled) askForAction(true);
          },
          'after-interactive-callback': () => {
            if (!cancelled) askForAction(false);
          },
        });
      } catch {
        fail();
        return;
      }
      if (id === undefined) {
        fail();
        return;
      }
      drawn = { api, id };
      widgetRef.current = drawn;
    };

    void start();

    return () => {
      cancelled = true;
      if (drawn !== null) {
        try {
          drawn.api.remove(drawn.id);
        } catch {
          // The widget is already gone with its page.
        }
      }
      widgetRef.current = null;
      tokenRef.current = null;
      askForAction(false);
      settle('idle');
    };
  }, [element, attempt, client, action, theme, settle, release, askForAction]);

  /** The proof in hand, or the one that is on its way, or - when the check cannot run - that it failed. */
  const getProof = useCallback((): Promise<Proof> => {
    if (statusRef.current === 'off') return Promise.resolve({ kind: 'off' });
    if (tokenRef.current !== null)
      return Promise.resolve({ kind: 'token', token: tokenRef.current });
    if (statusRef.current === 'failed') {
      // Say so now, and draw the widget again for the next try: a script that was blocked a moment ago may load now.
      setAttempt((count) => count + 1);
      return Promise.resolve({ kind: 'failed' });
    }
    return new Promise<Proof>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const wait = (proof: Proof) => {
        clearTimeout(timer);
        resolve(proof);
      };
      const giveUp = () => {
        // A visitor who is ticking the box is not "blocked": the wait goes on for as long as the widget asks them to do something.
        if (needsActionRef.current) {
          timer = setTimeout(giveUp, PROOF_WAIT_MS);
          return;
        }
        waitersRef.current = waitersRef.current.filter((waiter) => waiter !== wait);
        // A widget that gave no answer at all is drawn again, so the next try starts from a new one.
        setAttempt((count) => count + 1);
        resolve({ kind: 'failed' });
      };
      timer = setTimeout(giveUp, PROOF_WAIT_MS);
      waitersRef.current.push(wait);
    });
  }, []);

  /** A new proof is asked for: the one that was just used is spent. */
  const renew = useCallback(() => {
    tokenRef.current = null;
    const widget = widgetRef.current;
    if (widget === null) return;
    try {
      widget.api.reset(widget.id);
    } catch {
      // The widget is gone; the next draw makes a proof.
    }
    if (statusRef.current === 'ready') settle('loading');
  }, [settle]);

  const withProof = useCallback(
    async <T>(send: (proof: string | undefined) => Promise<T>): Promise<T> => {
      const proof = await getProof();
      if (proof.kind === 'failed') throw new BotCheckUnreachableError();
      try {
        return await send(proof.kind === 'token' ? proof.token : undefined);
      } finally {
        if (proof.kind === 'token') renew();
      }
    },
    [getProof, renew],
  );

  return {
    attach: setElement,
    visible: status === 'loading' || status === 'ready' || status === 'failed',
    needsAction,
    withProof,
  };
};
