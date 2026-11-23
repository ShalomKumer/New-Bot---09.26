import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DEV_PROCESSES } from './dev-processes.mjs';

const root = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const api = JSON.parse(readFileSync(new URL('../apps/api/package.json', import.meta.url), 'utf8'));
const web = JSON.parse(readFileSync(new URL('../apps/web/package.json', import.meta.url), 'utf8'));

test('pnpm dev starts the API, the worker and the web app', () => {
  assert.equal(root.scripts.dev, 'node scripts/dev.mjs');
  assert.deepEqual(
    DEV_PROCESSES.map((process) => process.name),
    ['api', 'worker', 'web'],
  );
});

test('every process it starts is a script that exists', () => {
  const scripts = { '@app/api': api.scripts, '@app/web': web.scripts };
  for (const { args } of DEV_PROCESSES) {
    const [flag, packageName, script] = args;
    assert.equal(flag, '--filter');
    assert.ok(scripts[packageName]?.[script], `${packageName} has no "${script}" script`);
  }
});
