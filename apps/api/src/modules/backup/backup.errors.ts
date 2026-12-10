/** Why a copy or a restore stopped. A code and a fixed sentence: never a document, a key or a line of the copy. */
export type BackupErrorCode =
  | 'unknown-format'
  | 'bad-line'
  | 'truncated'
  | 'counts-differ'
  | 'target-not-empty'
  | 'copy-too-large'
  | 'upload-failed'
  | 'bad-key-file'
  | 'bad-arguments';

/** The facts of a refused upload that are safe to log: the HTTP status and S3's own short error code, never the headers or the body. */
export interface UploadDetail {
  readonly status: number | null;
  readonly s3Code: string | null;
}

/** The one error of the backup module. */
export class BackupError extends Error {
  constructor(
    readonly code: BackupErrorCode,
    message: string,
    readonly detail: UploadDetail | null = null,
  ) {
    super(message);
    this.name = 'BackupError';
  }
}
