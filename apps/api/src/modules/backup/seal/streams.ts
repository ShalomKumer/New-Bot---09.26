import { BACKUP_FORMAT } from '../backup.constants.js';
import { BackupError } from '../backup.errors.js';

const encoder = new TextEncoder();

/** The text of one line of a copy as bytes, with its line end. */
export const lineBytes = (line: string): Uint8Array => encoder.encode(`${line}\n`);

/**
 * A web stream that reads from an async source one piece at a time (a piece is read only when the consumer asks, so the database is read as
 * fast as the compression and the seal take it), and that gives the source back when the consumer stops early.
 */
export const streamOfChunks = (source: AsyncIterable<Uint8Array>): ReadableStream<Uint8Array> => {
  const iterator = source[Symbol.asyncIterator]();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const step = await iterator.next();
      if (step.done === true) {
        controller.close();
      } else {
        controller.enqueue(step.value);
      }
    },
    async cancel() {
      await iterator.return?.();
    },
  });
};

/** The lines of a copy as a stream of bytes, one line (and its line end) at a time. */
export const streamOfLines = (lines: AsyncIterable<string>): ReadableStream<Uint8Array> =>
  streamOfChunks(
    (async function* () {
      for await (const line of lines) yield lineBytes(line);
    })(),
  );

/** A stream that holds the given bytes and nothing else. */
export const streamOfBytes = (bytes: Uint8Array): ReadableStream<Uint8Array> =>
  streamOfChunks(
    (async function* () {
      await Promise.resolve();
      yield bytes;
    })(),
  );

/** Reads a whole stream into one array, and stops with `copy-too-large` the moment it passes `maxBytes`. */
export const collectStream = async (
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<Uint8Array> => {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        throw new BackupError(
          'copy-too-large',
          'The copy is larger than the most one upload holds',
        );
      }
      parts.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const whole = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.byteLength;
  }
  return whole;
};

/** The lines of a text stream, one at a time, without the line end. A last line with no line end is a line too. */
export async function* linesOf(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let rest = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      rest += decoder.decode(value, { stream: true });
      let end = rest.indexOf('\n');
      while (end !== -1) {
        yield rest.slice(0, end);
        rest = rest.slice(end + 1);
        end = rest.indexOf('\n');
      }
    }
    rest += decoder.decode();
    if (rest.length > 0) yield rest;
  } catch (error) {
    // A stream that cannot be decoded is not a copy: say so without quoting what was in it.
    if (error instanceof TypeError) {
      throw new BackupError('bad-line', `The ${BACKUP_FORMAT} copy is not valid text`);
    }
    throw error;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
