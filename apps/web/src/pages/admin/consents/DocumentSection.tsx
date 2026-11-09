import { ACCOUNT_LEGAL_DOCUMENTS } from '@app/shared';
import type { AdminDocumentCounts } from '../../../api/adminConsentsClient.js';
import { Badge } from '../../../components/ui/Badge.js';
import { Fact } from '../../../components/ui/Fact.js';
import { Section } from '../../../components/ui/Section.js';
import { documentLabel } from '../users/display.js';
import { accountsCount } from './display.js';
import { Version, Count } from './ReportBits.js';

/**
 * One document of the report: the version in force, how many accounts accepted it, an older one
 * or never, and who is still to accept.
 */
export const DocumentSection = ({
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
  <Section title={documentLabel(document)}>
    <p className="text-sm text-ink-muted">
      הגרסה בתוקף: <Version version={version} />
    </p>
    <dl className="flex flex-col gap-3">
      <Fact term="אישרו את הגרסה בתוקף">
        <Count part={counts.accepted} total={total} />
      </Fact>
      <Fact term="אישרו גרסה אחרת">
        <Count part={counts.older} total={total} />
      </Fact>
      <Fact term="לא אישרו אף פעם">
        <Count part={counts.never} total={total} />
      </Fact>
    </dl>
    {counts.versions.length > 0 && (
      <>
        <h3 className="text-sm font-medium">לפי גרסה</h3>
        <ul role="list" className="flex flex-col gap-1.5">
          {counts.versions.map((row) => (
            <li key={row.version} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                גרסה <Version version={row.version} />
              </span>
              <span className="text-ink-muted">{accountsCount(row.count)}</span>
              {row.version === version && <Badge tone="good">בתוקף</Badge>}
            </li>
          ))}
        </ul>
      </>
    )}
  </Section>
);
