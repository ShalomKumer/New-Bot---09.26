import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findViolations, isAllowed } from './check-licenses.mjs';

test('allows the permissive licences', () => {
  for (const licence of ['MIT', 'Apache-2.0', 'BSD-3-Clause', 'ISC'])
    assert.equal(isAllowed(licence), true);
});

test('refuses copyleft, unknown and empty', () => {
  for (const licence of [
    'GPL-3.0',
    'AGPL-3.0-only',
    'LGPL-2.1',
    'SSPL-1.0',
    'Unknown',
    '',
    undefined,
  ]) {
    assert.equal(isAllowed(licence), false, String(licence));
  }
});

test('OR passes with one allowed side, AND needs both', () => {
  assert.equal(isAllowed('(MIT OR GPL-3.0)'), true);
  assert.equal(isAllowed('(GPL-3.0 OR AGPL-3.0-only)'), false);
  assert.equal(isAllowed('(MIT AND Apache-2.0)'), true);
  assert.equal(isAllowed('(MIT AND GPL-3.0)'), false);
});

test('names every package under a refused licence', () => {
  const found = findViolations({
    MIT: [{ name: 'fine', versions: ['1.0.0'] }],
    'GPL-3.0': [{ name: 'bad', versions: ['2.0.0'] }, { name: 'worse' }],
  });
  assert.deepEqual(found, [
    { name: 'bad', versions: ['2.0.0'], licence: 'GPL-3.0' },
    { name: 'worse', versions: [], licence: 'GPL-3.0' },
  ]);
});
