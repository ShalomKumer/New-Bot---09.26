// A check of a site that is already running (docs/deploy.md, "Smoke test"): is it the site the deploy files describe, from the outside?
//
//   node scripts/smoke.mjs https://example.com                      what a stranger sees
//   SMOKE_GATE_USER=... SMOKE_GATE_PASSWORD=... node scripts/smoke.mjs https://example.com    and what the operator sees
//
// It sends a few harmless requests and reads the answers; it signs in to nothing and writes nothing. The password is read from the
// environment, never from an argument (an argument stays in the shell's history). Exit code 0: every check passed. 1: one failed.
import { pathToFileURL } from 'node:url';

const YEAR_SECONDS = 31_536_000;

/** One check: its name and what was found. */
const result = (name, ok, detail) => ({ name, ok, detail });

/** The `max-age` of a Strict-Transport-Security header, or 0. */
const hstsSeconds = (header) => Number(/max-age=(\d+)/i.exec(header ?? '')?.[1] ?? 0);

/** What every answer of the site carries, the gate's refusal included. */
const headerChecks = (label, response) => [
  result(
    `${label}: HSTS for a year or more`,
    hstsSeconds(response.headers.get('strict-transport-security')) >= YEAR_SECONDS,
    response.headers.get('strict-transport-security') ?? 'no header',
  ),
  result(
    `${label}: nosniff`,
    response.headers.get('x-content-type-options') === 'nosniff',
    response.headers.get('x-content-type-options') ?? 'no header',
  ),
  result(
    `${label}: a content security policy without inline script or a wildcard`,
    (() => {
      const policy = response.headers.get('content-security-policy') ?? '';
      // Scripts from the site, and from Cloudflare's Turnstile host (docs/bot-check.md) - no other host, no inline script.
      return (
        /script-src 'self'( https:\/\/challenges\.cloudflare\.com)?(;|$)/.test(policy) &&
        !/unsafe-inline|unsafe-eval|\*/.test(policy)
      );
    })(),
    response.headers.get('content-security-policy') ?? 'no header',
  ),
  result(
    `${label}: no server name`,
    !response.headers.has('server') &&
      !response.headers.has('x-powered-by') &&
      !response.headers.has('via'),
    response.headers.get('server') ??
      response.headers.get('x-powered-by') ??
      response.headers.get('via') ??
      'none',
  ),
];

/**
 * Runs every check against `base` (an https address). `gate` is the operator's user and password, or null. `fetchImpl` is injected so a
 * test can answer for a site. Returns the checks in order.
 */
export const runSmoke = async ({ base, fetchImpl = fetch, gate = null }) => {
  const origin = new URL(base);
  const url = (path) => new URL(path, origin).href;
  const get = (path, init = {}) =>
    fetchImpl(url(path), { redirect: 'manual', cache: 'no-store', ...init });
  const checks = [];

  const plain = await get('/', {}).catch(() => null);
  const insecure = await fetchImpl(`http://${origin.host}/`, { redirect: 'manual' }).catch(
    () => null,
  );
  checks.push(
    result(
      'http is sent to https',
      insecure !== null &&
        [301, 302, 307, 308].includes(insecure.status) &&
        (insecure.headers.get('location') ?? '').startsWith('https://'),
      insecure === null ? 'no answer' : `${insecure.status} ${insecure.headers.get('location')}`,
    ),
  );

  checks.push(
    result(
      'the site asks for a password',
      plain !== null &&
        plain.status === 401 &&
        /^Basic/i.test(plain.headers.get('www-authenticate') ?? ''),
      plain === null ? 'no answer' : String(plain.status),
    ),
  );
  if (plain !== null) checks.push(...headerChecks('the gate’s refusal', plain));

  // Everything but TradingView's alert is behind the gate.
  for (const [label, path, init] of [
    ['the API', '/api/auth/me', {}],
    ['the old singular address', '/api/webhook/tradingview', {}],
    ['the alert address by GET', '/api/webhooks/tradingview', {}],
    ['the alert address in capitals', '/API/WEBHOOKS/TRADINGVIEW', { method: 'POST', body: '{}' }],
    [
      'the alert address with a trailing slash',
      '/api/webhooks/tradingview/',
      { method: 'POST', body: '{}' },
    ],
    [
      'the alert address with an encoded slash',
      '/api/webhooks/tradingview%2F',
      { method: 'POST', body: '{}' },
    ],
  ]) {
    const response = await get(path, init).catch(() => null);
    checks.push(
      result(
        `${label} is behind the gate`,
        response !== null && response.status === 401,
        response === null ? 'no answer' : String(response.status),
      ),
    );
  }

  // The alert itself is not: from here the API refuses it (this is not TradingView), with its one answer for every refusal.
  const alert = await get('/api/webhooks/tradingview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  }).catch(() => null);
  const alertBody = alert === null ? null : await alert.json().catch(() => null);
  checks.push(
    result(
      'TradingView’s alert gets past the gate and is refused by the API for a stranger',
      alert !== null && alert.status === 400 && alertBody?.error?.code === 'WEBHOOK_REFUSED',
      alert === null ? 'no answer' : `${alert.status} ${alertBody?.error?.code ?? ''}`.trim(),
    ),
  );

  if (gate !== null) {
    const authorization = `Basic ${Buffer.from(`${gate.user}:${gate.password}`).toString('base64')}`;
    const withGate = { headers: { authorization } };

    const page = await get('/', withGate).catch(() => null);
    checks.push(
      result(
        'the operator gets the page',
        page !== null &&
          page.status === 200 &&
          (page.headers.get('content-type') ?? '').includes('text/html'),
        page === null ? 'no answer' : `${page.status} ${page.headers.get('content-type')}`,
      ),
    );
    if (page !== null) {
      checks.push(...headerChecks('the page', page));
      checks.push(
        result(
          'the page is not cached without asking',
          page.headers.get('cache-control') === 'no-cache',
          page.headers.get('cache-control') ?? 'no header',
        ),
      );
    }

    const theme = await get('/theme.js', withGate).catch(() => null);
    checks.push(
      result(
        'the theme script is a file of the site',
        theme !== null && theme.status === 200,
        theme === null ? 'no answer' : String(theme.status),
      ),
    );

    const me = await get('/api/auth/me', withGate).catch(() => null);
    const meBody = me === null ? null : await me.json().catch(() => null);
    checks.push(
      result(
        'the API answers a stranger with a code and nothing else, and nothing is kept of it',
        me !== null &&
          me.status === 401 &&
          typeof meBody?.error?.code === 'string' &&
          /no-store/.test(me.headers.get('cache-control') ?? '') &&
          !me.headers.has('x-powered-by') &&
          !me.headers.has('via'),
        me === null ? 'no answer' : `${me.status} ${me.headers.get('cache-control') ?? ''}`.trim(),
      ),
    );
  }

  return checks;
};

const main = async () => {
  const base = process.argv[2];
  if (base === undefined || !base.startsWith('https://')) {
    console.error('Usage: node scripts/smoke.mjs https://<the site>');
    process.exitCode = 2;
    return;
  }
  const user = process.env.SMOKE_GATE_USER;
  const password = process.env.SMOKE_GATE_PASSWORD;
  const gate = user !== undefined && password !== undefined ? { user, password } : null;
  if (gate === null)
    console.warn('No SMOKE_GATE_USER and SMOKE_GATE_PASSWORD: the operator’s side is not checked.');

  const checks = await runSmoke({ base, gate });
  for (const check of checks) {
    console.warn(`${check.ok ? 'ok  ' : 'FAIL'}  ${check.name}  (${check.detail})`);
  }
  const failed = checks.filter((check) => !check.ok);
  console.warn(
    failed.length === 0 ? '\nEvery check passed.' : `\n${failed.length} check(s) failed.`,
  );
  process.exitCode = failed.length === 0 ? 0 : 1;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
