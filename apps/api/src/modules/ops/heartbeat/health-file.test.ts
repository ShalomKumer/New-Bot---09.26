import { mkdtempSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { isHealthFileFresh, writeHealthFile } from './health-file.js';

const folder = mkdtempSync(join(tmpdir(), 'health-file-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const NOW = new Date('2027-01-01T10:00:00Z');

/** A health file last written `secondsAgo` before `NOW`. */
const writtenSecondsAgo = (secondsAgo: number): string => {
  const path = join(folder, `beat-${String(secondsAgo)}`);
  writeHealthFile(NOW, path);
  const at = new Date(NOW.getTime() - secondsAgo * 1000);
  utimesSync(path, at, at);
  return path;
};

describe('the file the worker health check reads', () => {
  it('is fresh up to five minutes after it was written', () => {
    expect(isHealthFileFresh(NOW, writtenSecondsAgo(0))).toBe(true);
    expect(isHealthFileFresh(NOW, writtenSecondsAgo(300))).toBe(true);
  });

  it('is not fresh after that', () => {
    expect(isHealthFileFresh(NOW, writtenSecondsAgo(301))).toBe(false);
  });

  it('is not fresh when there is none: a worker that never finished a pass', () => {
    expect(isHealthFileFresh(NOW, join(folder, 'never-written'))).toBe(false);
  });
});
