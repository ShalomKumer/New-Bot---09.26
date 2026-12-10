import { describe, expect, it } from 'vitest';
import { BackupError } from '../backup.errors.js';
import { collectStream, linesOf, streamOfBytes, streamOfChunks } from './streams.js';

const bytesOf = (...parts: Array<number[] | string>): Uint8Array[] =>
  parts.map((part) =>
    typeof part === 'string' ? new TextEncoder().encode(part) : Uint8Array.from(part),
  );

const streamOfParts = (parts: Uint8Array[]): ReadableStream<Uint8Array> =>
  streamOfChunks(
    (async function* () {
      await Promise.resolve();
      yield* parts;
    })(),
  );

const linesFrom = async (parts: Uint8Array[]): Promise<string[]> => {
  const lines: string[] = [];
  for await (const line of linesOf(streamOfParts(parts))) lines.push(line);
  return lines;
};

describe('linesOf', () => {
  it('gives one line per line end, however the bytes are cut', async () => {
    expect(await linesFrom(bytesOf('one\ntw', 'o\n', '\nthree\n'))).toEqual([
      'one',
      'two',
      '',
      'three',
    ]);
  });

  it('gives a last line that has no line end, and nothing for an empty stream', async () => {
    expect(await linesFrom(bytesOf('a\nb'))).toEqual(['a', 'b']);
    expect(await linesFrom([])).toEqual([]);
  });

  it('keeps a Hebrew letter whole when its two bytes arrive in two pieces', async () => {
    const [first, second] = [new TextEncoder().encode('שלום\n')]
      .map((all) => [all.slice(0, 3), all.slice(3)])
      .flat();
    expect(await linesFrom([first as Uint8Array, second as Uint8Array])).toEqual(['שלום']);
  });

  it('refuses bytes that are not text, without quoting them', async () => {
    const error = await linesFrom([Uint8Array.from([0xff, 0xfe, 0x41, 0x0a])]).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(BackupError);
    expect((error as BackupError).code).toBe('bad-line');
    expect((error as Error).message).not.toContain('A\n');
  });
});

describe('collectStream', () => {
  it('joins the pieces in order', async () => {
    const whole = await collectStream(streamOfParts(bytesOf([1, 2], [3], [4, 5, 6])), 100);
    expect([...whole]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('stops with copy-too-large the moment the size passes the limit, at the limit exactly it goes through', async () => {
    expect((await collectStream(streamOfBytes(new Uint8Array(10)), 10)).byteLength).toBe(10);
    const error = await collectStream(streamOfBytes(new Uint8Array(11)), 10).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(BackupError);
    expect((error as BackupError).code).toBe('copy-too-large');
  });
});

describe('streamOfChunks', () => {
  it('reads the source only as fast as it is consumed, and gives the source back when the consumer stops', async () => {
    let produced = 0;
    let closed = false;
    const stream = streamOfChunks(
      (async function* () {
        try {
          for (;;) {
            produced += 1;
            await Promise.resolve();
            yield Uint8Array.of(produced);
          }
        } finally {
          closed = true;
        }
      })(),
    );
    const reader = stream.getReader();
    await reader.read();
    await reader.read();
    expect(produced).toBeLessThan(5);
    await reader.cancel();
    expect(closed).toBe(true);
  });
});
