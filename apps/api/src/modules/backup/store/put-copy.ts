import { createHash } from 'node:crypto';
import { AwsClient } from 'aws4fetch';
import type { BackupSettings } from '../../../platform/env.js';
import { UPLOAD_PAUSES_MS, UPLOAD_TIMEOUT_MS } from '../backup.constants.js';
import { BackupError, type UploadDetail } from '../backup.errors.js';

/** Where a sealed copy is put. The only thing the worker can do to the store: it can write a copy and it cannot read, list or delete one. */
export interface CopyStore {
  put(key: string, body: Uint8Array): Promise<void>;
}

export interface CopyStoreOptions {
  readonly settings: BackupSettings;
  /** The network, injectable so a test never reaches one. */
  readonly fetchImpl?: (request: Request) => Promise<Response>;
  /** The pause between two tries, injectable so a test does not wait. */
  readonly sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** A refusal a second try can change: the service busy or slow, never a refusal of the key or the bucket. */
const isWorthRetrying = (status: number): boolean =>
  status === 408 || status === 429 || status >= 500;

/** S3's own short name of an error (`AccessDenied`, `NoSuchBucket`), read from its answer; nothing else of the answer is kept. */
const s3CodeOf = async (response: Response): Promise<string | null> => {
  const text = (await response.text().catch(() => '')).slice(0, 4_096);
  return /<Code>([A-Za-z0-9]{1,64})<\/Code>/.exec(text)?.[1] ?? null;
};

/**
 * The store in an Amazon S3 bucket: one signed PUT of the whole sealed copy (S3 needs its length), signed with the hash of the bytes so S3
 * itself checks that they arrived whole. The address is the bucket's own name under `amazonaws.com` over https. The client does no retry of
 * its own (the body is read once); the tries are the ones here, a few, after short pauses, and only for a refusal a retry can change.
 * A failure carries the HTTP status and S3's error code and nothing else: never the headers, which hold the signature.
 */
export const createS3CopyStore = ({
  settings,
  fetchImpl = (request) => fetch(request),
  sleep = defaultSleep,
}: CopyStoreOptions): CopyStore => {
  const client = new AwsClient({
    accessKeyId: settings.accessKeyId,
    secretAccessKey: settings.secretAccessKey,
    service: 's3',
    region: settings.region,
    retries: 0,
  });

  return {
    async put(key, body) {
      const url = `https://${settings.bucket}.s3.${settings.region}.amazonaws.com/${key
        .split('/')
        .map(encodeURIComponent)
        .join('/')}`;
      const sha256 = createHash('sha256').update(body).digest('hex');
      // A bucket with a default retention (Object Lock, docs/database.md, ADR-15) asks every upload for Content-MD5 or a checksum header, and S3
      // refuses bytes that do not match it; the md5 is an integrity check here, not a secret or a signature.
      const md5 = createHash('md5').update(body).digest('base64');
      let detail: UploadDetail = { status: null, s3Code: null };

      for (let attempt = 0; attempt <= UPLOAD_PAUSES_MS.length; attempt += 1) {
        if (attempt > 0) await sleep(UPLOAD_PAUSES_MS[attempt - 1] ?? 0);
        let response: Response;
        try {
          const request = await client.sign(url, {
            method: 'PUT',
            body,
            headers: {
              'Content-Type': 'application/octet-stream',
              'Content-MD5': md5,
              'X-Amz-Content-Sha256': sha256,
            },
            signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
          });
          response = await fetchImpl(request);
        } catch {
          detail = { status: null, s3Code: null };
          continue;
        }
        if (response.ok) {
          await response.body?.cancel().catch(() => undefined);
          return;
        }
        detail = { status: response.status, s3Code: await s3CodeOf(response) };
        if (!isWorthRetrying(response.status)) break;
      }
      throw new BackupError('upload-failed', 'The copy could not be put into the bucket', detail);
    },
  };
};
