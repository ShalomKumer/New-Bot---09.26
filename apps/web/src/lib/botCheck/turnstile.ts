/**
 * Cloudflare's Turnstile in the page (docs/bot-check.md): the script is loaded only when a public form is on the screen, and the widget
 * is drawn by `render=explicit` into a place the page chose. The script is Cloudflare's own and is loaded from Cloudflare: they ask for
 * that, and a copy of it would stop working when they change it. The content security policy lets this one host in and no other.
 */

/** Where the script is: one fixed address, never read from anywhere. */
export const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** What a widget is drawn with. The names with a dash are Cloudflare's own. */
export interface TurnstileRenderOptions {
  readonly sitekey: string;
  /** The form this proof is for: the API refuses a proof made for another. */
  readonly action: string;
  /** The site's own saved theme, never `auto` (which follows the system and can disagree with the page). */
  readonly theme: 'light' | 'dark';
  readonly language: string;
  /** `flexible` fills the form's width but is never narrower than 300 px; a narrower place gets `compact`, so the widget stays inside the card. */
  readonly size: 'flexible' | 'compact';
  /** Nothing is drawn unless the visitor has to do something. */
  readonly appearance: 'interaction-only';
  readonly callback: (token: string) => void;
  readonly 'error-callback': (code?: string) => boolean;
  readonly 'expired-callback': () => void;
  readonly 'timeout-callback': () => void;
  /** The browser cannot run the widget at all (too old, or a feature switched off). */
  readonly 'unsupported-callback': () => void;
  readonly 'before-interactive-callback': () => void;
  readonly 'after-interactive-callback': () => void;
}

/** The part of `window.turnstile` this site uses. */
export interface TurnstileApi {
  render(container: HTMLElement, options: TurnstileRenderOptions): string | undefined;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** The narrowest place the flexible widget fits in: Cloudflare draws it at 300 px at least, so a narrower place gets the compact one. */
export const FLEXIBLE_MIN_WIDTH = 300;

let loading: Promise<TurnstileApi> | undefined;

/**
 * Adds Cloudflare's script to the page once and resolves with its API. A script that is blocked or does not load rejects, and the next
 * call tries again (a network that came back, a blocker that was switched off).
 */
export const loadTurnstile = (): Promise<TurnstileApi> => {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    if (window.turnstile !== undefined) {
      resolve(window.turnstile);
      return;
    }
    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.turnstile === undefined) {
        script.remove();
        reject(new Error('Turnstile did not define its API'));
        return;
      }
      resolve(window.turnstile);
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Turnstile could not be loaded'));
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
};

/** Forgets that the script was loaded: for the tests, which load a fake of it again and again. */
export const forgetTurnstileForTests = (): void => {
  loading = undefined;
};
