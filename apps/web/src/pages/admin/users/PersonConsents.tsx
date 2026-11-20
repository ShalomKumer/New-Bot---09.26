import type { AdminUserDetail } from '../../../api/adminUsersClient.js';
import { SectionCard } from '../../../dna/admin/SectionCard.js';
import { Moment } from '../../../dna/ui/Moment.js';
import { consentViaLabel, documentLabel, exchangeLabel } from './display.js';

/** The consents of one person, newest first: the document, its version, where it was given and when (evidence, so read only). */
export const PersonConsents = ({
  consents,
  truncated,
}: {
  readonly consents: AdminUserDetail['consents'];
  readonly truncated: boolean;
}) => (
  <SectionCard title="הסכמות">
    {consents.length === 0 ? (
      <p className="text-muted">אין הסכמות רשומות.</p>
    ) : (
      <>
        {truncated && (
          <p className="text-small text-muted">מוצגות {consents.length} ההסכמות האחרונות.</p>
        )}
        <ul role="list" className="divide-y divide-line">
          {consents.map((consent, index) => (
            <li
              key={`${consent.document}-${consent.version}-${consent.at}-${String(index)}`}
              className="py-3 first:pt-0 last:pb-0"
            >
              <p className="font-medium">
                {documentLabel(consent.document)} · גרסה{' '}
                <span dir="ltr" className="inline-block">
                  {consent.version}
                </span>
              </p>
              <p className="text-small text-muted">
                {consentViaLabel(consent.via)}
                {consent.exchange !== null && (
                  <>
                    {' · '}
                    <bdi>{exchangeLabel(consent.exchange)}</bdi>
                  </>
                )}{' '}
                · <Moment iso={consent.at} />
              </p>
            </li>
          ))}
        </ul>
      </>
    )}
  </SectionCard>
);
