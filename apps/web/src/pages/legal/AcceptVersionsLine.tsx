import { Fragment } from 'react';
import type { AccountLegalDocument } from '@app/shared';
import { LEGAL_DOCUMENTS } from '../../legal/documents.js';
import { ACCOUNT_DOCUMENT_NAMES } from '../../lib/legalPaths.js';
import { versionDateLabel } from '../../lib/versionDate.js';

/**
 * Under the box: the date of each text the person is about to accept ("נוסח תנאי השימוש מיום ..."). The consent is recorded per
 * version (L5), so the person sees which one it is, and a document that moved shows its new date (docs/design/legal.md, round 3).
 */
export const AcceptVersionsLine = ({
  documents,
}: {
  readonly documents: readonly AccountLegalDocument[];
}) => (
  <p className="text-small text-muted">
    {documents.map((document, index) => {
      const { version } = LEGAL_DOCUMENTS[document];
      return (
        <Fragment key={document}>
          {index > 0 && ' · '}
          נוסח {ACCOUNT_DOCUMENT_NAMES[document]} מיום{' '}
          <time dateTime={version}>{versionDateLabel(version)}</time>
        </Fragment>
      );
    })}
  </p>
);
