import { Link } from 'react-router';
import type { AdminUserDetail } from '../../../api/adminUsersClient.js';
import { SectionCard } from '../../../dna/admin/SectionCard.js';
import { textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { Moment } from '../../../dna/ui/Moment.js';

/**
 * The latest security events of one person, with the two ways into the whole log: the events the account made, and who looked at it.
 * An action is a code, so it is written in a monospace face, left to right; a failed one says so in a flag.
 */
export const PersonEvents = ({
  userId,
  events,
  truncated,
}: {
  readonly userId: string;
  readonly events: AdminUserDetail['events'];
  readonly truncated: boolean;
}) => (
  <SectionCard title="אירועי אבטחה אחרונים">
    <p className="flex flex-wrap gap-x-3">
      <Link to={`/admin/audit?actor=${userId}`} className={textActionClassName('link', '-ms-2.5')}>
        כל היומן של החשבון
      </Link>
      <Link to={`/admin/audit?target=${userId}`} className={textActionClassName('link')}>
        מי צפה בחשבון הזה
      </Link>
    </p>
    {events.length === 0 ? (
      <p className="text-muted">אין אירועים רשומים.</p>
    ) : (
      <>
        {truncated && <p className="text-small text-muted">מוצגים {events.length} האחרונים.</p>}
        <ul role="list" className="divide-y divide-line">
          {events.map((event, index) => (
            <li
              key={`${event.action}-${event.at}-${String(index)}`}
              className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
            >
              <p className="flex flex-wrap items-center gap-2">
                <span dir="ltr" className="font-mono text-small font-medium">
                  {event.action}
                </span>
                {event.outcome === 'failure' && <Flag kind="problem">נכשל</Flag>}
                {event.reason !== null && (
                  <span dir="ltr" className="font-mono text-small text-muted">
                    {event.reason}
                  </span>
                )}
              </p>
              {/* Separate items, not one line of text: a Hebrew date, an address and a browser each keep
                  their own direction and wrap between them, never inside one. */}
              <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-small text-muted">
                <Moment iso={event.at} />
                {event.ip !== null && <bdi dir="ltr">{event.ip}</bdi>}
                {(event.browser !== null || event.os !== null) && (
                  <bdi dir="ltr">
                    {[event.browser, event.os].filter((part) => part !== null).join(' · ')}
                  </bdi>
                )}
              </p>
            </li>
          ))}
        </ul>
      </>
    )}
  </SectionCard>
);
