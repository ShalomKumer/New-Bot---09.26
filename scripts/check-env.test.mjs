import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

// `deploy/check-env.sh` runs on the server before an update builds anything (docs/deploy.md, "Updating"): it refuses an environment file with a
// hidden or non-ASCII character in a setting, which is what stopped the first certificate (a direction mark typed with the Hebrew keyboard before
// the address in ACME_EMAIL). The files hold secrets, so the point of these tests is as much what it never prints as what it refuses.
// They need a real bash: where there is none (a Windows shell without Git Bash on its path) they are skipped, and CI on Linux runs them.
const root = join(fileURLToPath(import.meta.url), '..', '..');
const script = join(root, 'deploy', 'check-env.sh').replaceAll('\\', '/');
const bashWorks =
  spawnSync('bash', ['-c', 'echo ok'], { encoding: 'utf8' }).stdout?.trim() === 'ok';

const folder = mkdtempSync(join(tmpdir(), 'check-env-'));
after(() => rmSync(folder, { recursive: true, force: true }));

let count = 0;
/** Writes a file with exactly these bytes and returns its path, written with forward slashes for bash. */
const fileOf = (text) => {
  count += 1;
  const path = join(folder, `env-${count}`);
  writeFileSync(path, text, 'utf8');
  return path.replaceAll('\\', '/');
};

/** Runs the check over these files; the text it printed is returned whole, so a test can look for what must never be in it. */
const check = (...paths) => {
  const run = spawnSync('bash', [script, ...paths], { encoding: 'utf8' });
  return { code: run.status, text: `${run.stdout}${run.stderr}` };
};

const DIRECTION_MARK = '‏';
const SECRET = 'S3cretValueThatMustNeverBePrinted';

describe('check-env.sh', { skip: !bashWorks && 'bash is not available here (CI runs it)' }, () => {
  it('lets a plain file through, with comments in any language and blank lines', () => {
    const path = fileOf(
      `# הערה בעברית\n\nSITE_ADDRESS=app.example.test\nACME_EMAIL=owner@example.test\n   # indented comment\n`,
    );
    const { code, text } = check(path);
    assert.equal(code, 0);
    assert.equal(text, '');
  });

  it('refuses a direction mark in a value, names the file, the line and the setting, and prints nothing of the value', () => {
    const path = fileOf(
      `SITE_ADDRESS=app.example.test\nACME_EMAIL=${DIRECTION_MARK}owner@example.test\n`,
    );
    const { code, text } = check(path);
    assert.equal(code, 1);
    assert.match(text, new RegExp(`${path}:2: ACME_EMAIL`));
    assert.doesNotMatch(text, /owner@example\.test/);
    assert.doesNotMatch(text, new RegExp(DIRECTION_MARK));
  });

  it('never prints a secret that sits on the same line as the mark', () => {
    const path = fileOf(`JWT_SECRET=${DIRECTION_MARK}${SECRET}\n`);
    const { code, text } = check(path);
    assert.equal(code, 1);
    assert.match(text, /JWT_SECRET/);
    assert.ok(!text.includes(SECRET), 'the value must not be printed');
  });

  it('masks a mark inside the name of the setting, so the output has no hidden character either', () => {
    const path = fileOf(`SITE${DIRECTION_MARK}_ADDRESS=app.example.test\n`);
    const { code, text } = check(path);
    assert.equal(code, 1);
    assert.match(text, /SITE\?+_ADDRESS/);
    assert.doesNotMatch(text, new RegExp(DIRECTION_MARK));
  });

  it('refuses Windows line endings, which a server file made in a Windows editor carries on every line', () => {
    const path = fileOf('SITE_ADDRESS=app.example.test\r\nACME_EMAIL=owner@example.test\r\n');
    const { code, text } = check(path);
    assert.equal(code, 1);
    assert.match(text, /SITE_ADDRESS/);
    assert.match(text, /ACME_EMAIL/);
  });

  it('refuses a byte-order mark at the start of the file, which Notepad adds', () => {
    const path = fileOf('﻿SITE_ADDRESS=app.example.test\n');
    const { code, text } = check(path);
    assert.equal(code, 1);
    assert.match(text, /:1: \?+SITE_ADDRESS/);
  });

  it('refuses a tab, and does not take a line with no setting name for a name', () => {
    const path = fileOf(`NAME=a\tb\n${SECRET}é\n`);
    const { code, text } = check(path);
    assert.equal(code, 1);
    assert.match(text, /:1: NAME/);
    assert.match(text, /:2: \(a line with no setting name\)/);
    assert.ok(!text.includes(SECRET), 'a line with no "=" may be a secret on its own');
  });

  it('checks every file it is given and says which one has the fault', () => {
    const clean = fileOf('SITE_ADDRESS=app.example.test\n');
    const dirty = fileOf(`ACME_EMAIL=${DIRECTION_MARK}owner@example.test\n`);
    const { code, text } = check(clean, dirty);
    assert.equal(code, 1);
    assert.ok(text.includes(dirty));
    assert.ok(!text.includes(clean));
  });

  it('refuses a file that is not there', () => {
    const { code, text } = check(join(folder, 'nothing-here').replaceAll('\\', '/'));
    assert.equal(code, 1);
    assert.match(text, /missing/);
  });

  it('lets the two example files of the repository through: what a new server starts from is plain', () => {
    const { code, text } = check(
      join(root, 'deploy', 'stack.env.example').replaceAll('\\', '/'),
      join(root, 'deploy', 'api.env.example').replaceAll('\\', '/'),
    );
    assert.equal(text, '');
    assert.equal(code, 0);
  });
});
