import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { BackupSettings } from '../../../platform/env.js';
import { UPLOAD_PAUSES_MS, UPLOAD_TIMEOUT_MS } from '../backup.constants.js';
import { BackupError } from '../backup.errors.js';
import { createS3CopyStore } from './put-copy.js';

const settings: BackupSettings = {
  bucket: 'skm-backups-test',
  region: 'eu-central-1',
  accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
  recipient: 'age1unused',
};
const body = Uint8Array.from({ length: 300 }, (_, i) => i % 251);
const XML = (code: string): string =>
  `<?xml version="1.0"?><Error><Code>${code}</Code><Message>m</Message></Error>`;

/** A store whose network is a list of answers, one per try; it records every request it was given. */
const storeWith = (answers: Array<Response | Error>) => {
  const seen: Request[] = [];
  const fetchImpl = vi.fn((request: Request): Promise<Response> => {
    seen.push(request);
    const next = answers.shift() ?? new Response('', { status: 200 });
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  const sleep = vi.fn((): Promise<void> => Promise.resolve());
  return { store: createS3CopyStore({ settings, fetchImpl, sleep }), seen, fetchImpl, sleep };
};

describe('the S3 store', () => {
  it('makes one signed PUT with the whole body, under the bucket’s own https name', async () => {
    const { store, seen } = storeWith([new Response('', { status: 200 })]);
    await store.put('copies/2026/12/skm-20261210T013000Z.jsonl.gz.age', body);

    expect(seen).toHaveLength(1);
    const request = seen[0] as Request;
    expect(request.method).toBe('PUT');
    expect(request.url).toBe(
      'https://skm-backups-test.s3.eu-central-1.amazonaws.com/copies/2026/12/skm-20261210T013000Z.jsonl.gz.age',
    );
    expect(new Uint8Array(await request.arrayBuffer())).toEqual(body);
    expect(request.headers.get('content-type')).toBe('application/octet-stream');
  });

  it('gives every try a time limit, so a connection that hangs cannot hold the copy loop for ever', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const { store, seen } = storeWith([new Response('', { status: 200 })]);
    await store.put('copies/a.age', body);
    expect(timeout).toHaveBeenCalledWith(UPLOAD_TIMEOUT_MS);
    expect((seen[0] as Request).signal.aborted).toBe(false);
    timeout.mockRestore();
  });

  it('signs with the hash of the bytes, so S3 itself checks that they arrived whole', async () => {
    const { store, seen } = storeWith([new Response('', { status: 200 })]);
    await store.put('copies/a.age', body);
    const request = seen[0] as Request;
    expect(request.headers.get('x-amz-content-sha256')).toBe(
      createHash('sha256').update(body).digest('hex'),
    );
    // A bucket with Object Lock wants Content-MD5 (or a checksum header) on every upload; S3 checks the bytes against it.
    expect(request.headers.get('content-md5')).toBe(
      createHash('md5').update(body).digest('base64'),
    );
    const authorization = request.headers.get('authorization') ?? '';
    expect(authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/\d{8}\/eu-central-1\/s3\/aws4_request, SignedHeaders=.*x-amz-content-sha256.*, Signature=[0-9a-f]{64}$/,
    );
  });

  it('never puts the secret key on the wire: not in a header and not in the address', async () => {
    const { store, seen } = storeWith([new Response('', { status: 200 })]);
    await store.put('copies/a.age', body);
    const request = seen[0] as Request;
    const everything = [request.url, ...[...request.headers.values()]].join('\n');
    expect(everything).not.toContain(settings.secretAccessKey);
  });

  it('keeps every part of a key that is not a letter or a digit from changing the address', async () => {
    const { store, seen } = storeWith([new Response('', { status: 200 })]);
    await store.put('copies/a b/ç.age', body);
    expect((seen[0] as Request).url).toBe(
      'https://skm-backups-test.s3.eu-central-1.amazonaws.com/copies/a%20b/%C3%A7.age',
    );
  });

  it('tries again after a busy service, pausing first, and goes through on the second try', async () => {
    const { store, fetchImpl, sleep } = storeWith([
      new Response(XML('SlowDown'), { status: 503 }),
      new Response('', { status: 200 }),
    ]);
    await store.put('copies/a.age', body);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(UPLOAD_PAUSES_MS[0]);
  });

  it('does not try again after a refusal a retry cannot change, and says only the status and the S3 code', async () => {
    const { store, fetchImpl } = storeWith([new Response(XML('AccessDenied'), { status: 403 })]);
    const error = await store.put('copies/a.age', body).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BackupError);
    expect((error as BackupError).code).toBe('upload-failed');
    expect((error as BackupError).detail).toEqual({ status: 403, s3Code: 'AccessDenied' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('gives up after the last try of a network that does not answer, with no detail to quote', async () => {
    const { store, fetchImpl } = storeWith([
      new Error('ECONNRESET at https://x?secret=1'),
      new Error('ETIMEDOUT'),
      new Error('ENOTFOUND'),
    ]);
    const error = await store.put('copies/a.age', body).catch((e: unknown) => e);
    expect(fetchImpl).toHaveBeenCalledTimes(UPLOAD_PAUSES_MS.length + 1);
    expect((error as BackupError).code).toBe('upload-failed');
    expect((error as BackupError).detail).toEqual({ status: null, s3Code: null });
    expect((error as Error).message).not.toContain('secret');
  });

  it('keeps no part of a refusing answer but its short code: a body that is not XML gives no code', async () => {
    const { store } = storeWith([
      new Response('<html>SENTINEL secret page</html>', { status: 400 }),
    ]);
    const error = await store.put('copies/a.age', body).catch((e: unknown) => e);
    expect((error as BackupError).detail).toEqual({ status: 400, s3Code: null });
    expect(JSON.stringify(error).toLowerCase()).not.toContain('sentinel');
  });
});
