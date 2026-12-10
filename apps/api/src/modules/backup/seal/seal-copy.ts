import { Decrypter, Encrypter } from 'age-encryption';
import { MAX_SEALED_COPY_BYTES } from '../backup.constants.js';
import { collectStream, streamOfBytes } from './streams.js';

/**
 * Compresses a copy and seals it to the owner's PUBLIC age key (docs/database.md, "Backups"): the server holds only the public half, so it
 * can write a copy and can never read one. The result is the bytes of the file, never a plain text one - the plain lines exist only as
 * they pass through memory. Stops with `copy-too-large` when the sealed copy passes the size one upload holds.
 */
export const sealCopy = async ({
  lines,
  recipient,
}: {
  readonly lines: ReadableStream<Uint8Array>;
  readonly recipient: string;
}): Promise<Uint8Array> => {
  const encrypter = new Encrypter();
  encrypter.addRecipient(recipient);
  const compressed = lines.pipeThrough(new CompressionStream('gzip'));
  const sealed = await encrypter.encrypt(compressed);
  return collectStream(sealed, MAX_SEALED_COPY_BYTES);
};

/**
 * Opens a sealed copy with the owner's PRIVATE age key and gives back its lines as a stream of text bytes. Used on the owner's machine,
 * never on the server. A wrong key, or a copy that was changed, cut short or is not an age file, fails when the stream is read.
 */
export const openCopy = async ({
  sealed,
  identity,
}: {
  readonly sealed: Uint8Array;
  readonly identity: string;
}): Promise<ReadableStream<Uint8Array>> => {
  const decrypter = new Decrypter();
  decrypter.addIdentity(identity);
  const compressed = await decrypter.decrypt(streamOfBytes(sealed));
  return compressed.pipeThrough(new DecompressionStream('gzip'));
};
