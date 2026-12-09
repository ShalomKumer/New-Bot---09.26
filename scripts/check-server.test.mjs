import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

// The firewall part of `deploy/check-server.sh`: `ufw status` answers only to root, and the first real run printed its ERROR line on a machine that
// was ready. The part is cut out of the file and run with stand-ins for `id`, `sudo` and `ufw` first on the path, so the tests need no root and no
// firewall. They need a real bash: where there is none they are skipped, and CI on Linux runs them.
const root = join(fileURLToPath(import.meta.url), '..', '..');
const bashWorks =
  spawnSync('bash', ['-c', 'echo ok'], { encoding: 'utf8' }).stdout?.trim() === 'ok';

const file = readFileSync(join(root, 'deploy', 'check-server.sh'), 'utf8');
const say = file.split('\n').find((line) => line.startsWith('say() {'));
const start = file.indexOf('echo "== The firewall');
const end = file.indexOf('if [ "$failed" -eq 0 ]');
const firewallPart = file.slice(start, end);

const folder = mkdtempSync(join(tmpdir(), 'check-server-'));
after(() => rmSync(folder, { recursive: true, force: true }));

let count = 0;
/** Runs the firewall part with these stand-ins (their bodies are bash) first on the path; what it printed and the `failed` flag come back. */
const run = (standIns) => {
  count += 1;
  const bin = join(folder, `bin-${count}`);
  mkdirSync(bin);
  for (const [name, body] of Object.entries(standIns)) {
    const path = join(bin, name);
    writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`, 'utf8');
    chmodSync(path, 0o755);
  }
  const script = `set -u\nfailed=0\n${say}\n${firewallPart}\necho "failed=$failed"\n`;
  const result = spawnSync('bash', ['-c', script], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` },
  });
  return `${result.stdout}${result.stderr}`;
};

const NOT_ROOT = 'echo 1000';
const ROOT = 'echo 0';
const RULES = 'echo "Status: active"; echo "22/tcp ALLOW Anywhere"';
const NEEDS_ROOT = 'echo "ERROR: You need to be root to run this script" >&2; exit 1';

describe(
  'check-server.sh, the firewall',
  { skip: !bashWorks && 'bash is not available here (CI runs it)' },
  () => {
    it('reads the rules as root', () => {
      const out = run({ id: ROOT, ufw: RULES, sudo: 'exit 1' });
      assert.match(out, /Status: active/);
      assert.match(out, /22\/tcp/);
      assert.match(out, /failed=0/);
    });

    it('reads the rules through sudo, asked not to prompt for a password, when it is allowed', () => {
      const sudo = '[ "$1 $2 $3" = "-n ufw status" ] && { echo "Status: active"; exit 0; }; exit 2';
      const out = run({ id: NOT_ROOT, ufw: NEEDS_ROOT, sudo });
      assert.match(out, /Status: active/);
      assert.doesNotMatch(out, /ERROR/);
      assert.match(out, /failed=0/);
    });

    it('prints no ERROR line when it is not root and cannot sudo, tells the person what to run, and is not a failure', () => {
      const out = run({
        id: NOT_ROOT,
        ufw: NEEDS_ROOT,
        sudo: 'echo "sudo: a password is required" >&2; exit 1',
      });
      assert.doesNotMatch(out, /ERROR/);
      assert.doesNotMatch(out, /a password is required/);
      assert.match(out, /sudo ufw status/);
      assert.match(out, /failed=0/);
    });

    it('does not take the answer of a ufw that refused for a list of rules', () => {
      const out = run({ id: ROOT, ufw: NEEDS_ROOT, sudo: 'exit 1' });
      assert.doesNotMatch(out, /ERROR/);
      assert.match(out, /sudo ufw status/);
      assert.match(out, /failed=0/);
    });
  },
);
