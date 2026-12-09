import { vi } from 'vitest';
import {
  forgetTurnstileForTests,
  type TurnstileApi,
  type TurnstileRenderOptions,
} from '../lib/botCheck/turnstile.js';

/** Cloudflare's widget as a test sees it: what it was drawn with, and the ways Cloudflare would answer. */
export interface FakeTurnstile {
  readonly api: {
    readonly render: ReturnType<typeof vi.fn<TurnstileApi['render']>>;
    readonly reset: ReturnType<typeof vi.fn<TurnstileApi['reset']>>;
    readonly remove: ReturnType<typeof vi.fn<TurnstileApi['remove']>>;
  };
  /** What the widget at `index` (the last one by default) was drawn with. */
  readonly options: (index?: number) => TurnstileRenderOptions;
  /** Cloudflare gives the visitor a proof. */
  readonly solve: (token: string, index?: number) => void;
  /** Cloudflare says the proof the page holds is too old. */
  readonly expire: (index?: number) => void;
  /** Cloudflare needs the visitor to tick a box, or no longer does. */
  readonly interactive: (on: boolean, index?: number) => void;
  /** Cloudflare gives up. */
  readonly fail: (index?: number) => void;
  /** The browser cannot run the widget at all. */
  readonly unsupported: (index?: number) => void;
}

/**
 * Puts a fake of Cloudflare's script on the window, as if it had loaded - so the page's own loader finds it and adds no script. The
 * tests never reach Cloudflare. Call `removeFakeTurnstile` after each test.
 */
export const installFakeTurnstile = (): FakeTurnstile => {
  forgetTurnstileForTests();
  const drawn: TurnstileRenderOptions[] = [];
  const api = {
    render: vi.fn<TurnstileApi['render']>((_container, options) => {
      drawn.push(options);
      return `widget-${drawn.length}`;
    }),
    reset: vi.fn<TurnstileApi['reset']>(),
    remove: vi.fn<TurnstileApi['remove']>(),
  };
  window.turnstile = api;

  const at = (index: number | undefined): TurnstileRenderOptions => {
    const found = drawn[index ?? drawn.length - 1];
    if (found === undefined) throw new Error('No widget was drawn');
    return found;
  };
  return {
    api,
    options: at,
    solve: (token, index) => at(index).callback(token),
    expire: (index) => at(index)['expired-callback'](),
    interactive: (on, index) =>
      on ? at(index)['before-interactive-callback']() : at(index)['after-interactive-callback'](),
    fail: (index) => {
      at(index)['error-callback']('300030');
    },
    unsupported: (index) => {
      at(index)['unsupported-callback']();
    },
  };
};

/** Takes the fake and the page's memory of it away, and the scripts a test let the loader add. */
export const removeFakeTurnstile = (): void => {
  delete window.turnstile;
  forgetTurnstileForTests();
  for (const script of document.head.querySelectorAll('script[src*="challenges.cloudflare.com"]')) {
    script.remove();
  }
};
