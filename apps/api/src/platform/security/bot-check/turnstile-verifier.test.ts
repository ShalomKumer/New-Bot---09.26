import { describe, expect, it, vi } from 'vitest';
import type { BotCheckSettings } from '../../env/bot-check.js';
import {
  TURNSTILE_TIMEOUT_MS,
  TURNSTILE_VERIFY_URL,
  createTurnstileVerifier,
} from './turnstile-verifier.js';

/** Cloudflare's own dummy keys: they pass every proof, and they are published for trying the check out. */
const DUMMY: BotCheckSettings = {
  siteKey: '1x00000000000000000000AA',
  secretKey: '1x0000000000000000000000000000000AA',
  expectedHostname: null,
};
const PRODUCTION: BotCheckSettings = { ...DUMMY, expectedHostname: 'skm.example' };

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A verifier whose Cloudflare answers with `respond`. */
const verifierWith = (respond: () => Promise<Response>, settings = DUMMY) => {
  const fetchImpl = vi.fn<typeof fetch>(respond);
  return { fetchImpl, verifier: createTurnstileVerifier({ settings, fetchImpl }) };
};

describe('what the verifier asks of Cloudflare', () => {
  it('posts the secret key and the proof in a form body, to Cloudflare, with a time limit, and nothing of the visitor', async () => {
    const { fetchImpl, verifier } = verifierWith(async () => json({ success: true }));
    await verifier.verify({ token: 'proof-123', action: 'contact' });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(TURNSTILE_VERIFY_URL);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ 'content-type': 'application/x-www-form-urlencoded' });
    const body = new URLSearchParams(String(init?.body));
    expect(body.get('secret')).toBe(DUMMY.secretKey);
    expect(body.get('response')).toBe('proof-123');
    // The visitor's address is not sent: Cloudflare learns of the visitor from the widget alone.
    expect([...body.keys()].sort()).toEqual(['response', 'secret']);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(TURNSTILE_TIMEOUT_MS).toBeLessThanOrEqual(10_000);
  });

  it('puts the secret key nowhere but the body: not in the address', async () => {
    const { fetchImpl, verifier } = verifierWith(async () => json({ success: true }));
    await verifier.verify({ token: 'proof-123', action: 'contact' });
    expect(String(fetchImpl.mock.calls[0]![0])).not.toContain(DUMMY.secretKey);
  });
});

describe('a good proof', () => {
  it('passes (the dummy keys answer no action and `example.com`, and are not asked)', async () => {
    const { verifier } = verifierWith(async () =>
      json({ success: true, hostname: 'example.com', 'error-codes': [] }),
    );
    expect(await verifier.verify({ token: 't', action: 'register' })).toEqual({
      outcome: 'passed',
      codes: [],
    });
  });

  it('in production passes only for this form and this site, the hostname in any case', async () => {
    const { verifier } = verifierWith(
      async () => json({ success: true, hostname: 'SKM.example', action: 'register' }),
      PRODUCTION,
    );
    expect((await verifier.verify({ token: 't', action: 'register' })).outcome).toBe('passed');
  });

  it('in production refuses a proof that was made for another form', async () => {
    const { verifier } = verifierWith(
      async () => json({ success: true, hostname: 'skm.example', action: 'contact' }),
      PRODUCTION,
    );
    expect(await verifier.verify({ token: 't', action: 'register' })).toEqual({
      outcome: 'refused',
      codes: ['action-mismatch'],
    });
  });

  it('in production refuses a proof made on another site, and one that names no action or no site, with a word of our own for each', async () => {
    const cases = [
      [{ success: true, hostname: 'other.example', action: 'register' }, 'hostname-mismatch'],
      [{ success: true, hostname: 'skm.example' }, 'action-mismatch'],
      [{ success: true, action: 'register' }, 'hostname-mismatch'],
      [{ success: true, hostname: 'example.com' }, 'hostname-mismatch'],
    ] as const;
    for (const [answer, code] of cases) {
      const { verifier } = verifierWith(async () => json(answer), PRODUCTION);
      expect(await verifier.verify({ token: 't', action: 'register' })).toEqual({
        outcome: 'refused',
        codes: [code],
      });
    }
  });
});

describe('a proof that is not good, which is the visitor’s side', () => {
  it.each([
    'invalid-input-response',
    'timeout-or-duplicate',
    'missing-input-response',
    'bad-request',
  ])('refuses it for %s', async (code) => {
    const { verifier } = verifierWith(async () => json({ success: false, 'error-codes': [code] }));
    expect(await verifier.verify({ token: 't', action: 'contact' })).toEqual({
      outcome: 'refused',
      codes: [code],
    });
  });

  it('refuses it when Cloudflare says so with an error status and a proper body', async () => {
    const { verifier } = verifierWith(async () =>
      json({ success: false, 'error-codes': ['invalid-input-response'] }, 400),
    );
    expect((await verifier.verify({ token: 't', action: 'contact' })).outcome).toBe('refused');
  });

  it('keeps only words that look like Cloudflare’s codes, so free text never reaches the log', async () => {
    const { verifier } = verifierWith(async () =>
      json({
        success: false,
        'error-codes': [
          'invalid-input-response',
          'Some Free Text With Spaces',
          42,
          'a'.repeat(200),
        ],
      }),
    );
    expect(await verifier.verify({ token: 't', action: 'contact' })).toEqual({
      outcome: 'refused',
      codes: ['invalid-input-response'],
    });
  });
});

describe('our own key is wrong, which is not the visitor’s fault', () => {
  it.each(['invalid-input-secret', 'missing-input-secret'])(
    'says misconfigured for %s',
    async (code) => {
      const { verifier } = verifierWith(async () =>
        json({ success: false, 'error-codes': [code] }, 400),
      );
      expect(await verifier.verify({ token: 't', action: 'contact' })).toEqual({
        outcome: 'misconfigured',
        codes: [code],
      });
    },
  );
});

describe('Cloudflare cannot be asked, so nobody can pass', () => {
  it('says unavailable when the request fails', async () => {
    const { verifier } = verifierWith(async () => {
      throw new TypeError('fetch failed');
    });
    expect((await verifier.verify({ token: 't', action: 'contact' })).outcome).toBe('unavailable');
  });

  it('says unavailable when the time limit runs out', async () => {
    const { verifier } = verifierWith(async () => {
      throw new DOMException('The operation timed out', 'TimeoutError');
    });
    expect((await verifier.verify({ token: 't', action: 'contact' })).outcome).toBe('unavailable');
  });

  it('says unavailable for a server error, even one with a proper body', async () => {
    for (const status of [500, 502, 503]) {
      const { verifier } = verifierWith(async () =>
        json({ success: false, 'error-codes': ['internal-error'] }, status),
      );
      expect((await verifier.verify({ token: 't', action: 'contact' })).outcome).toBe(
        'unavailable',
      );
    }
  });

  it('says unavailable for Cloudflare’s own internal-error', async () => {
    const { verifier } = verifierWith(async () =>
      json({ success: false, 'error-codes': ['internal-error'] }),
    );
    expect(await verifier.verify({ token: 't', action: 'contact' })).toEqual({
      outcome: 'unavailable',
      codes: ['internal-error'],
    });
  });

  it('says unavailable for an answer that is not JSON, or not the promised shape', async () => {
    for (const respond of [
      async () => new Response('<html>blocked</html>', { status: 200 }),
      async () => json('yes'),
      async () => json({ ok: true }),
      async () => json({ success: 'true' }),
      async () => json(null),
    ]) {
      const { verifier } = verifierWith(respond);
      expect((await verifier.verify({ token: 't', action: 'contact' })).outcome).toBe(
        'unavailable',
      );
    }
  });

  it('never lets a success through on an error status', async () => {
    const { verifier } = verifierWith(async () => json({ success: true }, 400));
    expect((await verifier.verify({ token: 't', action: 'contact' })).outcome).toBe('unavailable');
  });
});
