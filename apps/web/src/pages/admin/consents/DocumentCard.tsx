import type { ACCOUNT_LEGAL_DOCUMENTS } from '@app/shared';
import type { AdminDocumentCounts } from '../../../api/adminConsentsClient.js';
import { NumberTile, Tiles } from '../../../dna/admin/NumberTile.js';
import { SectionCard } from '../../../dna/admin/SectionCard.js';
import { ShareBar } from '../../../dna/admin/ShareBar.js';
import { CircleCheckIcon } from '../../../dna/icons/icons.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { documentLabel } from '../labels.js';
import { accountsCount, share } from './display.js';
import { Version } from './ReportBits.js';

/**
 * One document of the report: the version in force, a bar and three tiles (who accepted it, an older one, or never), and the count
 * per version with "בתוקף" on the one in force.
 */
export const DocumentCard = ({
  document,
  version,
  counts,
  total,
}: {
  readonly document: (typeof ACCOUNT_LEGAL_DOCUMENTS)[number];
  readonly version: string;
  readonly counts: AdminDocumentCounts;
  readonly total: number;
}) => (
  <SectionCard title={documentLabel(document)}>
    <p className="text-small text-muted">
      הגרסה בתוקף: <Version version={version} />
    </p>
    <ShareBar accepted={counts.accepted} older={counts.older} total={total} />
    <Tiles>
      <NumberTile
        label="אישרו את הגרסה בתוקף"
        value={counts.accepted}
        share={share(counts.accepted, total)}
      />
      <NumberTile label="אישרו גרסה אחרת" value={counts.older} share={share(counts.older, total)} />
      <NumberTile label="לא אישרו אף פעם" value={counts.never} share={share(counts.never, total)} />
    </Tiles>
    {counts.versions.length > 0 && (
      <>
        <h3 className="text-label font-semibold">לפי גרסה</h3>
        <ul role="list" className="flex flex-col gap-2">
          {counts.versions.map((row) => (
            <li key={row.version} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                גרסה <Version version={row.version} />
              </span>
              <span className="text-small text-muted">{accountsCount(row.count)}</span>
              {row.version === version && (
                <Flag kind="ok" icon={<CircleCheckIcon />}>
                  בתוקף
                </Flag>
              )}
            </li>
          ))}
        </ul>
      </>
    )}
  </SectionCard>
);
