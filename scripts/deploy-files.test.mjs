import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

// Tripwires over the files that put the site on a server (docs/deploy.md). They read the files as text: a rule the deploy depends on -
// one published port, the gate around everything but the alert, a policy with no inline script - fails here when a change drops it,
// and not on a server. Where a rule is about the running site, `scripts/smoke.mjs` checks it from outside.
const root = join(fileURLToPath(import.meta.url), '..', '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

const compose = read('deploy/compose.yaml');
// Comments explain the file and name what it does not do; only the directives count.
const caddyfile = read('deploy/caddy/Caddyfile')
  .split('\n')
  .filter((line) => !line.trim().startsWith('#'))
  .join('\n');
const dockerfile = read('deploy/Dockerfile');
const dockerignore = read('.dockerignore');
const update = read('deploy/update.sh');
const apiEnvExample = read('deploy/api.env.example');
const stackEnvExample = read('deploy/stack.env.example');

/** The text of each service of the compose file, by name: the lines under its two-space key up to the next one. */
const services = (() => {
  const lines = compose.split('\n');
  const start = lines.findIndex((line) => line === 'services:');
  const found = {};
  let name = null;
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line) && line.trim() !== '') break;
    const key = /^ {2}([a-z][a-z0-9-]*):\s*$/.exec(line);
    if (key !== null) {
      name = key[1];
      found[name] = [];
    } else if (name !== null) {
      found[name].push(line);
    }
  }
  return Object.fromEntries(Object.entries(found).map(([key, body]) => [key, body.join('\n')]));
})();

describe('compose.yaml', () => {
  it('runs the three services the deploy is made of, and no database of its own', () => {
    assert.deepEqual(Object.keys(services).sort(), ['api', 'caddy', 'worker']);
  });

  it('publishes a port from Caddy only: a port Docker publishes goes around the host firewall', () => {
    for (const [name, body] of Object.entries(services)) {
      if (name === 'caddy') continue;
      assert.doesNotMatch(body, /^\s+ports:/m, `${name} must not publish a port`);
      assert.doesNotMatch(body, /network_mode:\s*host/, `${name} must not use the host network`);
    }
  });

  it('publishes Caddy on IPv4 only, written out, and only 80 and 443', () => {
    const published = [...services.caddy.matchAll(/^\s+- '([^']+:\d+:\d+)'$/gm)].map((m) => m[1]);

    assert.deepEqual(published.sort(), ['0.0.0.0:443:443', '0.0.0.0:80:80']);
  });

  it('keeps every service from gaining power: read only, no capability it does not name, no new privileges', () => {
    for (const [name, body] of Object.entries(services)) {
      assert.match(body, /<<: \*hardened/, `${name} must take the hardened settings`);
    }
    const hardened = compose.slice(compose.indexOf('x-hardened'), compose.indexOf('services:'));
    assert.match(hardened, /read_only: true/);
    assert.match(hardened, /cap_drop:\s*\n\s+- ALL/);
    assert.match(hardened, /no-new-privileges:true/);
    assert.match(hardened, /init: true/);
    assert.match(hardened, /max-size: 10m/);
    // Only Caddy gets a capability back: the one that lets it listen on 80 and 443.
    assert.match(services.caddy, /cap_add:\s*\n\s+- NET_BIND_SERVICE/);
    assert.doesNotMatch(services.api + services.worker, /cap_add|privileged/);
  });

  it('never mounts the Docker socket or a folder of the host', () => {
    assert.doesNotMatch(compose, /docker\.sock/);
    for (const [name, body] of Object.entries(services)) {
      const block = /^ {4}volumes:\n((?: {6}- .*\n?)+)/m.exec(body)?.[1] ?? '';
      const volumes = [...block.matchAll(/^ {6}- ([^:\s]+):/gm)].map((m) => m[1]);
      for (const source of volumes) {
        assert.match(source, /^[a-z][a-z-]*$/, `${name}: ${source} is not a named volume`);
      }
    }
  });

  it('gives the worker time to finish a send before it is killed, and the API a little over its own shutdown', () => {
    const seconds = (body) => Number(/stop_grace_period:\s*(\d+)s/.exec(body)?.[1] ?? 0);

    assert.ok(seconds(services.worker) >= 60, 'a send has a 10 s deadline and a read another');
    assert.ok(seconds(services.api) > 10, 'the server waits up to 10 s for requests to finish');
  });

  it('starts the worker and Caddy only after the API is healthy, and tags every image by the commit', () => {
    for (const name of ['worker', 'caddy']) {
      assert.match(services[name], /condition: service_healthy/);
    }
    assert.match(services.api, /healthcheck:/);
    for (const body of Object.values(services)) assert.match(body, /\$\{IMAGE_TAG:\?/);
  });

  it('asks the worker whether its engine loop still passes, with the compiled check', () => {
    assert.match(
      services.worker,
      /test: \['CMD', 'node', 'apps\/api\/dist\/scripts\/worker-health\.js'\]/,
    );
    // Long enough for the worker to connect and finish its first pass, short enough that update.sh (180 s) hears of a failure.
    const seconds = (name) =>
      Number(new RegExp(`${name}: ([0-9]+)s`).exec(services.worker)?.[1] ?? 0);
    const retries = Number(/retries: (\d+)/.exec(services.worker)?.[1] ?? 0);
    const decided = seconds('start_period') + seconds('interval') * retries;
    assert.ok(decided >= 60 && decided <= 130, `the worker is judged after ${decided} s`);
  });

  it('gives the API and the worker the same environment file, and Caddy only what it needs', () => {
    assert.match(services.api, /env_file: api\.env/);
    assert.match(services.worker, /env_file: api\.env/);
    assert.doesNotMatch(services.caddy, /env_file/);
    for (const name of ['SITE_ADDRESS', 'ACME_EMAIL', 'GATE_USER', 'GATE_PASSWORD_HASH']) {
      assert.match(services.caddy, new RegExp(`${name}: \\$\\{${name}:\\?`));
    }
  });
});

describe('the Caddyfile', () => {
  /** The directives of the part of the file after the one `basic_auth` line: what needs the password. */
  const [beforeGate, afterGate] = caddyfile.split(/^\s*basic_auth\s*\{/m);

  it('puts the whole site behind a password but the one alert address', () => {
    assert.equal(caddyfile.match(/basic_auth\s*\{/g)?.length, 1);
    // What comes before the password: only the alert's own handle serves anything.
    assert.equal(beforeGate.match(/\breverse_proxy\b/g)?.length, 1);
    assert.doesNotMatch(beforeGate, /\bfile_server\b|\btry_files\b/);
    // What serves the pages and the rest of the API comes after it.
    assert.match(afterGate, /\bfile_server\b/);
    assert.match(afterGate, /handle \/api\/\*/);
  });

  it('lets through exactly POST on exactly /api/webhooks/tradingview: no case, slash or encoding but that one', () => {
    const matcher = /@alert\s*\{([^}]*)\}/.exec(caddyfile)?.[1] ?? '';

    assert.match(matcher, /method POST/);
    assert.match(matcher, /path_regexp \^\/api\/webhooks\/tradingview\$/);
    assert.doesNotMatch(matcher, /\(\?i\)|\*|\bpath \//);
    assert.equal(caddyfile.match(/handle @alert/g)?.length, 1);
  });

  it('keeps the gate’s password from the API', () => {
    assert.match(afterGate, /header_up -Authorization/);
  });

  it('sets the security headers of every answer: a year of HSTS, nosniff, no referrer, a policy with no inline script', () => {
    assert.match(caddyfile, /Strict-Transport-Security "max-age=31536000; includeSubDomains/);
    assert.match(caddyfile, /X-Content-Type-Options "nosniff"/);
    assert.match(caddyfile, /Referrer-Policy "no-referrer"/);
    assert.match(caddyfile, /^\s*-Server$/m);

    const policy = /Content-Security-Policy "([^"]+)"/.exec(caddyfile)?.[1] ?? '';
    assert.match(policy, /default-src 'self'/);
    // The one host that is let in is Cloudflare's, for its script and its frame (docs/bot-check.md) - nothing else and nowhere else.
    assert.match(policy, /script-src 'self' https:\/\/challenges\.cloudflare\.com(;|$)/);
    assert.match(policy, /frame-src https:\/\/challenges\.cloudflare\.com(;|$)/);
    assert.match(policy, /frame-ancestors 'none'/);
    assert.match(policy, /object-src 'none'/);
    assert.match(policy, /base-uri 'self'/);
    assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval|\*|data:|blob:/);
    assert.deepEqual(policy.match(/https?:\/\/[^\s;]+/g), [
      'https://challenges.cloudflare.com',
      'https://challenges.cloudflare.com',
    ]);
  });

  it('puts the security headers on error answers too, and last: the gate’s 401 and a proxy that cannot reach the API', () => {
    // Caddy drops what the site's own `header` set when a handler fails: the same snippet is imported into the error handler.
    assert.match(caddyfile, /^\(security\) \{/m);
    assert.equal(caddyfile.match(/^\s*import security$/gm)?.length, 2);
    assert.match(caddyfile, /handle_errors \{\s*import security\s*\}/);
    // Deferred, so they win over the API's own and so `Via`, which the proxy adds, can be taken out at all.
    const snippet = /\(security\) \{([\s\S]*?)\n\}/.exec(caddyfile)?.[1] ?? '';
    assert.match(snippet, /^\s*defer$/m);
    assert.match(snippet, /^\s*-Via$/m);
    assert.match(snippet, /^\s*-Server$/m);
  });

  it('speaks HTTP/1.1 and HTTP/2 over TCP only: HTTP/3 would be advertised on a port that is not published', () => {
    assert.match(caddyfile, /protocols h1 h2/);
  });

  it('writes no query string, cookie or password to the access log', () => {
    assert.match(caddyfile, /request>uri regexp "\\\?\.\*" ""/);
    assert.match(caddyfile, /request>headers>Authorization delete/);
    assert.match(caddyfile, /request>headers>Cookie delete/);
    // A live proof of the bot check (good once, for a few minutes) is not written to the access log either (docs/bot-check.md).
    assert.match(caddyfile, /request>headers>X-Bot-Check delete/);
    assert.match(caddyfile, /resp_headers>Set-Cookie delete/);
  });

  it('trusts no forwarded header, listens on IPv4 only and has no admin interface', () => {
    assert.doesNotMatch(caddyfile, /trusted_proxies/);
    assert.match(caddyfile, /default_bind 0\.0\.0\.0/);
    assert.match(caddyfile, /^\s*admin off$/m);
  });

  it('reads every value of the site from the environment: no host name, address or hash in the file', () => {
    for (const name of ['SITE_ADDRESS', 'ACME_EMAIL', 'GATE_USER', 'GATE_PASSWORD_HASH']) {
      assert.match(caddyfile, new RegExp(`\\{\\$${name}\\}`));
    }
    assert.doesNotMatch(caddyfile, /\$2[aby]\$\d+\$/);
  });
});

describe('the Dockerfile and what is sent to it', () => {
  it('runs the API as a user that is not root, from compiled code, with production dependencies only', () => {
    const apiStage = dockerfile.slice(dockerfile.indexOf('AS api'), dockerfile.indexOf('AS caddy'));

    assert.match(apiStage, /^USER node$/m);
    assert.match(apiStage, /--prod/);
    assert.match(apiStage, /apps\/api\/dist\/server\.js/);
    assert.match(apiStage, /ENV NODE_ENV=production/);
    assert.doesNotMatch(apiStage, /^COPY \. /m);
  });

  it('builds every image from a base image pinned by its digest, so the base of a build is the same on any day', () => {
    const froms = dockerfile
      .split('\n')
      .filter((line) => /^FROM\s/.test(line))
      .map((line) => line.trim().split(/\s+/));
    const stages = new Set(froms.map((parts) => parts[parts.indexOf('AS') + 1]));
    // `FROM <an earlier stage>` has nothing to pin; every other FROM names an image of a registry.
    const external = froms.filter((parts) => !stages.has(parts[1]));

    assert.ok(external.length >= 3, 'the Dockerfile has its base images');
    for (const parts of external) {
      assert.match(
        parts[1],
        /^[a-z0-9./_-]+:[\w.-]+@sha256:[0-9a-f]{64}$/,
        `${parts[1]} is written as name:tag@sha256:<digest>`,
      );
    }
  });

  it('copies no environment file and no whole context into an image', () => {
    assert.doesNotMatch(dockerfile, /\.env\b/);
    assert.doesNotMatch(dockerfile, /^COPY \.\s/m);
  });

  it('does not send a secret or a note of the machine to the build', () => {
    for (const line of [
      '.env',
      '**/.env',
      'deploy/*.env',
      'DB USER.txt',
      '.git',
      '**/node_modules',
    ]) {
      assert.ok(dockerignore.split('\n').includes(line), `${line} must be in .dockerignore`);
    }
  });
});

describe('the rehearsal that CI runs', () => {
  const rehearse = read('deploy/rehearse.sh');
  const ci = read('.github/workflows/ci.yml');

  it('is a job of CI that runs the rehearsal, which builds the images through the compose file itself', () => {
    assert.match(ci, /bash deploy\/rehearse\.sh/);
    // The images are the ones the compose file builds: a build of its own in CI would be a stack the server never runs.
    assert.doesNotMatch(ci, /docker build /);
    assert.match(rehearse, /compose build/);
  });

  it('runs the real compose file with a database added, and the real update.sh: not a copy of what they do', () => {
    assert.match(rehearse, /COMPOSE_FILE="[^"]*compose\.yaml:[^"]*compose\.rehearsal\.yaml"/);
    assert.match(rehearse, /bash "\$ROOT\/deploy\/update\.sh"/);
    const override = read('deploy/compose.rehearsal.yaml');
    assert.match(override, /^ {2}mongo:/m);
    assert.match(override, /image: mongo:/);
    // The server's own stack has no database: that is Atlas.
    assert.doesNotMatch(compose, /mongo/);
  });

  it('refuses to run where a real deploy’s files are, and removes what it writes', () => {
    assert.match(rehearse, /for file in stack\.env api\.env \.last-good/);
    assert.match(rehearse, /rm -f stack\.env api\.env \.last-good/);
    assert.match(rehearse, /trap cleanup EXIT/);
  });

  it('starts the server before the indexes, to see it refuse, and only then deploys, which makes them', () => {
    const refuse = rehearse.indexOf('Indexes are missing');
    const deploy = rehearse.indexOf('update.sh"');

    assert.ok(refuse > 0 && deploy > refuse);
    // The step is run by update.sh, and once more by compose.sh to see that it is safe to repeat.
    assert.match(
      rehearse,
      /compose\.sh" run --rm --no-deps -T api node apps\/api\/dist\/scripts\/db-indexes\.js/,
    );
  });

  it('sees the worker start in its log, beside the health check that `up --wait` waits for', () => {
    assert.match(rehearse, /Worker started/);
    assert.match(rehearse, /compose ps -q worker/);
  });

  it('looks at what runs: a read only file system for the API, the worker and Caddy, a user that is not root, no published port of the API', () => {
    assert.match(rehearse, /for service in api worker caddy/);
    assert.match(rehearse, /ReadonlyRootfs/);
    assert.match(rehearse, /\.Config\.User/);
    assert.match(rehearse, /HostPort/);
  });

  it('runs the smoke test against Caddy with the operator’s side checked', () => {
    assert.match(rehearse, /scripts\/smoke\.mjs" https:\/\/localhost/);
    assert.match(rehearse, /SMOKE_GATE_USER=/);
    assert.match(rehearse, /SMOKE_GATE_PASSWORD=/);
  });

  it('checks the certificate like any other: Caddy’s authority is trusted by name, nothing is switched off', () => {
    assert.match(rehearse, /NODE_EXTRA_CA_CERTS=/);
    assert.doesNotMatch(
      rehearse,
      /NODE_TLS_REJECT_UNAUTHORIZED|--insecure|curl [^\n]*\s-[a-zA-Z]*k[a-zA-Z]*\s/,
    );
  });

  it('uses no secret: the keys are made on the spot or are the documentation examples', () => {
    assert.match(rehearse, /AKIAIOSFODNN7EXAMPLE/);
    assert.match(rehearse, /ENCRYPTION_KEY=\$\(head -c 32 \/dev\/urandom/);
    assert.doesNotMatch(rehearse, /mongodb\+srv:/);
  });

  it('never switches the real exchange on: a rehearsal that anyone can run touches play money and nothing else', () => {
    assert.doesNotMatch(rehearse, /BINANCE_MAINNET/);
    assert.doesNotMatch(rehearse, /REAL_MONEY_OPEN/);
  });
});

describe('the deploy script and the examples', () => {
  it('stops at the first failure, builds a commit and nothing else, and runs the index step before it starts', () => {
    assert.match(update, /^set -euo pipefail$/m);
    assert.match(update, /git status --porcelain/);
    assert.ok(
      update.indexOf('db-indexes.js') < update.indexOf('up -d'),
      'the indexes are made before the stack starts',
    );
    assert.match(update, /--wait/);
  });

  it('refuses a hidden character in a setting before it builds anything', () => {
    const check = update.indexOf('bash check-env.sh');

    assert.ok(check > 0, 'update.sh runs the check of the environment files');
    assert.ok(check > update.indexOf('api.env is missing'), 'the files are known to be there');
    assert.ok(
      check < update.indexOf('compose build'),
      'nothing is built from a file that is refused',
    );
    // It runs with the repository's own files, from the folder of update.sh, and reads every file it is given as plain bytes.
    assert.doesNotMatch(read('deploy/check-env.sh'), /^\s*(grep|sed|awk)\s/m);
  });

  it('stops the API and the worker AFTER the build and BEFORE the index step, only when the release asks for it', () => {
    const stop = update.indexOf('stop api worker');

    assert.match(update, /STOP_BEFORE_INDEX:-0}" = "1"/);
    assert.ok(
      stop > update.indexOf('compose build'),
      'the build is made while the old stack still serves',
    );
    assert.ok(
      stop < update.indexOf('db-indexes.js'),
      'nothing that does not know the new field is writing while the index step runs',
    );
    // It is a choice of the release, never the default: an ordinary update keeps the old stack up until the new one is healthy.
    assert.doesNotMatch(update, /^compose stop/m);
    // When the index step then fails, the operator is told that nothing is serving, instead of finding out from the alerts.
    assert.match(update, /The API and the worker are STOPPED/);
  });

  it('goes back to the last good deploy when the new one does not become healthy', () => {
    assert.match(update, /\.last-good/);
    assert.match(update, /IMAGE_TAG="\$PREVIOUS"/);
  });

  it('puts the old indexes back before it starts the old images: the new index step dropped what the new code no longer declares', () => {
    const rollback = update.slice(update.indexOf('Going back to'));
    const indexStep = rollback.indexOf('db-indexes.js');
    const start = rollback.indexOf('up -d');

    assert.ok(indexStep > 0 && start > indexStep);
    assert.match(rollback.slice(0, start), /IMAGE_TAG="\$PREVIOUS" compose run/);
  });

  it('has a way in for the operator’s own commands, which the compose file would otherwise refuse for want of IMAGE_TAG', () => {
    const wrapper = read('deploy/compose.sh');

    assert.match(wrapper, /^set -euo pipefail$/m);
    assert.match(wrapper, /\.last-good/);
    assert.match(
      wrapper,
      /IMAGE_TAG="\$\(cat \.last-good\)" exec docker compose --env-file stack\.env "\$@"/,
    );
    // Every command the guide gives is that wrapper, never a bare compose that stops at the missing tag.
    const guide = read('docs/deploy.md');
    assert.doesNotMatch(guide, /^\s*docker compose --env-file stack\.env (run|logs|exec|ps)/m);
    assert.match(
      guide,
      /bash deploy\/compose\.sh run --rm --no-deps api node apps\/api\/dist\/scripts\/grant-admin\.js/,
    );
    assert.match(guide, /bash deploy\/compose\.sh run --rm --no-deps -e MONGODB_URI=/);
    assert.match(guide, /bash deploy\/compose\.sh logs/);
  });

  it('has no secret in the examples: the keys and passwords are empty', () => {
    for (const name of [
      'ENCRYPTION_KEY',
      'JWT_SECRET',
      'GOOGLE_CLIENT_SECRET',
      'MONGODB_URI',
      'MAIL_FROM',
      'SES_ACCESS_KEY_ID',
      'SES_SECRET_ACCESS_KEY',
      'TURNSTILE_SITE_KEY',
      'TURNSTILE_SECRET_KEY',
      'BACKUP_S3_BUCKET',
      'BACKUP_ACCESS_KEY_ID',
      'BACKUP_SECRET_ACCESS_KEY',
      'BACKUP_AGE_RECIPIENT',
    ]) {
      assert.match(apiEnvExample, new RegExp(`^${name}=$`, 'm'), `${name} must be empty`);
    }
    assert.match(stackEnvExample, /^GATE_PASSWORD_HASH=''$/m);
  });

  it('asks of a public server what production asks: the proxy count, and both lines of the testnet', () => {
    assert.match(apiEnvExample, /^NODE_ENV=production$/m);
    assert.match(apiEnvExample, /^TRUST_PROXY_HOPS=1$/m);
    assert.match(apiEnvExample, /^BINANCE_NETWORK=testnet$/m);
    assert.match(apiEnvExample, /^ALLOW_TESTNET_IN_PRODUCTION=true$/m);
    // The real exchange is described and never switched on in a file that is copied: both lines are the owner's own, written on the server.
    assert.match(apiEnvExample, /^# BINANCE_MAINNET=true$/m);
    assert.match(apiEnvExample, /^# REAL_MONEY_OPEN=true$/m);
    assert.doesNotMatch(apiEnvExample, /^BINANCE_MAINNET=/m);
    assert.doesNotMatch(apiEnvExample, /^REAL_MONEY_OPEN=/m);
    // The old owner-only switch is gone: a copied line of it would stop the server at boot.
    assert.doesNotMatch(apiEnvExample, /^REAL_MONEY_OWNER_ID=/m);
    assert.match(
      apiEnvExample,
      /^TRADINGVIEW_WEBHOOK_IPS=(\d+\.\d+\.\d+\.\d+,){3}\d+\.\d+\.\d+\.\d+$/m,
    );
  });
});
