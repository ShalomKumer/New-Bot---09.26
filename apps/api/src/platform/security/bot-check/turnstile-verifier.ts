import type { BotCheckAction } from '@app/shared';
import type { BotCheckSettings } from '../../env/bot-check.js';

/** Cloudflare's address for asking whether a proof is good. Fixed, never read from the environment. */
export const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** One try, and no more than this long: a form that waits on Cloudflare must not hang. */
export const TURNSTILE_TIMEOUT_MS = 5_000;

/**
 * What asking Cloudflare came to:
 * - `passed`: a good proof, for this form (and, in production, for this site).
 * - `refused`: the visitor's side - missing, wrong, spent or expired, or made for another form or site.
 * - `unavailable`: Cloudflare could not be asked or did not answer in a way we understand - nobody can pass now.
 * - `misconfigured`: Cloudflare refused OUR secret key. Also nobody can pass, but the operator must be told, and the visitor must
 *   never be told they failed.
 */
export type VerifyOutcome = 'passed' | 'refused' | 'unavailable' | 'misconfigured';

export interface VerifyResult {
  readonly outcome: VerifyOutcome;
  /** Cloudflare's own error codes (fixed words such as `invalid-input-secret`), for the operator's log. Never the token. */
  readonly codes: readonly string[];
}

/** Asks Cloudflare whether one proof is good for one form. It never throws. */
export interface BotCheckVerifier {
  verify(input: { readonly token: string; readonly action: BotCheckAction }): Promise<VerifyResult>;
}

export interface TurnstileVerifierDependencies {
  readonly settings: BotCheckSettings;
  /** Injected so tests can fake Cloudflare: no test reaches the real network. */
  readonly fetchImpl?: typeof fetch;
}

interface Answer {
  readonly success: boolean;
  readonly codes: readonly string[];
  readonly hostname: string | undefined;
  readonly action: string | undefined;
}

const ERROR_CODE_PATTERN = /^[a-z0-9-]{1,64}$/;

/** The parts of Cloudflare's answer that are used, or null when the answer is not the shape that was promised. */
const answerOf = (value: unknown): Answer | null => {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record['success'] !== 'boolean') return null;
  const rawCodes = record['error-codes'];
  // Only words that look like Cloudflare's own codes are kept, so a strange answer can never put free text in the log.
  const codes = Array.isArray(rawCodes)
    ? rawCodes
        .filter((code): code is string => typeof code === 'string' && ERROR_CODE_PATTERN.test(code))
        .slice(0, 8)
    : [];
  return {
    success: record['success'],
    codes,
    hostname: typeof record['hostname'] === 'string' ? record['hostname'] : undefined,
    action: typeof record['action'] === 'string' ? record['action'] : undefined,
  };
};

const UNAVAILABLE: VerifyResult = { outcome: 'unavailable', codes: [] };

/** Our own words (not Cloudflare's) for a good proof that was made on another host name, or for another form. */
export const HOSTNAME_MISMATCH = 'hostname-mismatch';
export const ACTION_MISMATCH = 'action-mismatch';

/**
 * The Turnstile verifier (docs/bot-check.md). The secret key travels in the body of a server-to-server POST, never in a URL where it
 * could end up in a log. The visitor's own address is NOT sent (`remoteip` is optional): Cloudflare learns of the visitor from the
 * widget in the page, and the server adds nothing to it.
 */
export const createTurnstileVerifier = ({
  settings,
  fetchImpl = fetch,
}: TurnstileVerifierDependencies): BotCheckVerifier => ({
  verify: async ({ token, action }) => {
    let response: Response;
    try {
      response = await fetchImpl(TURNSTILE_VERIFY_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        body: new URLSearchParams({ secret: settings.secretKey, response: token }).toString(),
        signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_MS),
      });
    } catch {
      return UNAVAILABLE;
    }
    if (response.status >= 500) {
      await response.body?.cancel().catch(() => undefined);
      return UNAVAILABLE;
    }

    let answer: Answer | null;
    try {
      answer = answerOf(await response.json());
    } catch {
      return UNAVAILABLE;
    }
    if (answer === null) return UNAVAILABLE;

    if (answer.success) {
      if (!response.ok) return UNAVAILABLE;
      // In production the proof must also be for this form and this site. Cloudflare's dummy keys answer neither (always
      // `example.com`, no action), so on a development machine and in the tests the two are not asked (a rehearsal runs in
      // production mode, so a form posted there with the dummy pair would be refused: the smoke test posts none). A refusal here
      // carries a fixed word of our own, so the operator can tell a widget made for another host name from a bot.
      if (settings.expectedHostname !== null) {
        const sameSite = answer.hostname?.toLowerCase() === settings.expectedHostname.toLowerCase();
        if (!sameSite) return { outcome: 'refused', codes: [HOSTNAME_MISMATCH] };
        if (answer.action !== action) return { outcome: 'refused', codes: [ACTION_MISMATCH] };
      }
      return { outcome: 'passed', codes: [] };
    }

    if (
      answer.codes.includes('missing-input-secret') ||
      answer.codes.includes('invalid-input-secret')
    ) {
      return { outcome: 'misconfigured', codes: answer.codes };
    }
    if (answer.codes.includes('internal-error')) {
      return { outcome: 'unavailable', codes: answer.codes };
    }
    return { outcome: 'refused', codes: answer.codes };
  },
});
