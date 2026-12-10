import { mongo } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { BackupError } from './backup.errors.js';
import { documentLine, endLine, headerLine, parseLine } from './copy-format.js';

const codeOf = (line: string): string | undefined => {
  try {
    parseLine(line);
  } catch (error) {
    return error instanceof BackupError ? error.code : 'other';
  }
  return undefined;
};

describe('the lines of a copy', () => {
  it('reads back the header, a document and the last line it wrote', () => {
    const at = new Date('2026-12-10T01:30:00.000Z');
    expect(parseLine(headerLine(at, 'trading'))).toEqual({
      kind: 'header',
      header: {
        format: 'skm-backup',
        version: 1,
        createdAt: at.toISOString(),
        database: 'trading',
      },
    });
    // A number comes back as the BSON type it was written as: the copy is read with `promoteValues: false`, so this is an Int32.
    expect(
      parseLine(
        documentLine('users', {
          _id: 'a',
          n: new mongo.BSON.Int32(1),
          d: new mongo.BSON.Double(5),
        }),
      ),
    ).toEqual({
      kind: 'document',
      collection: 'users',
      document: { _id: 'a', n: new mongo.BSON.Int32(1), d: new mongo.BSON.Double(5) },
    });
    expect(parseLine(endLine({ users: 2, orders: 0 }))).toEqual({
      kind: 'end',
      counts: { users: 2, orders: 0 },
    });
  });

  it('is one line each: a document with a line break in its text stays on one line', () => {
    expect(documentLine('users', { _id: 1, note: 'one\ntwo\r\nthree' })).not.toMatch(/[\r\n]/);
  });

  it('refuses a layout it does not know, by its code', () => {
    expect(
      codeOf(JSON.stringify({ format: 'skm-backup', version: 2, createdAt: 'x', database: 'd' })),
    ).toBe('unknown-format');
  });

  it('refuses what is not one of the three kinds, and never quotes the line', () => {
    for (const line of [
      '',
      'not json',
      '[1,2]',
      '42',
      'null',
      '{"c":"users"}',
      '{"c":5,"d":{}}',
      '{"end":true}',
      '{"end":true,"counts":{"users":-1}}',
      '{"end":true,"counts":{"users":1.5}}',
      '{"end":true,"counts":{"users":"2"}}',
      '{"format":"other"}',
    ]) {
      expect(codeOf(line), line).toBe('bad-line');
    }
    let message = '';
    try {
      parseLine('{"c":"users","d":[SENTINEL-secret]}');
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }
    expect(message.length).toBeGreaterThan(0);
    expect(message.toLowerCase()).not.toContain('sentinel');
  });
});
