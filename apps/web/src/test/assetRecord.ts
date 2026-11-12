/// <reference types="node" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect } from 'vitest';

// For the folders that hold files from other people (fonts, icons): a SOURCE.md names each file and the SHA-256 it had when it
// was read, and these helpers let a test fail for a file that was replaced, added or removed without that record changing.

/** Every file under `dir`, as a path relative to it with forward slashes. */
export const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'));

/** The table rows of a record, `| \`file\` | ... | \`sha256\` |`, as file to hash. */
export const recordedHashes = (record: string): Map<string, string> =>
  new Map(
    [...record.matchAll(/^\|\s*`([^`]+)`\s*\|[^|]*\|[^|]*\|\s*`([0-9a-f]{64})`\s*\|$/gm)].map(
      (match) => [match[1] as string, match[2] as string],
    ),
  );

/** The SHA-256 of a file, in hex. */
export const sha256Of = (path: string): string =>
  createHash('sha256').update(readFileSync(path)).digest('hex');

/** Fails unless the record lists exactly the files of `dir` (but for the record itself), each with the hash it has. */
export const expectRecordMatches = (dir: string, record: string): void => {
  const listed = recordedHashes(record);
  const onDisk = filesUnder(dir).filter((file) => file !== 'SOURCE.md');

  expect([...listed.keys()].sort()).toEqual(onDisk.sort());
  for (const file of onDisk) {
    expect([file, sha256Of(join(dir, file))]).toEqual([file, listed.get(file)]);
  }
};
