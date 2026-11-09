import { Link } from 'react-router';
import type { AdminAuditEntry } from '../../../api/adminAuditClient.js';
import { Badge } from '../../../components/ui/Badge.js';
import { Moment } from '../../../components/ui/Moment.js';
import { actionLabel, targetLabel } from './display.js';
import { LINK } from './auditStyles.js';

/** One entry of the security log: what happened, who did it, to whom, where from and when. */
export const Entry = ({ entry }: { readonly entry: AdminAuditEntry }) => (
  <li
    id={`entry-${entry.id}`}
    // Not in the tab order, but it can take the focus: after "load more" the first new entry gets it.
    tabIndex={-1}
    className="flex flex-col gap-1.5 rounded-xl border border-line p-4 outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
  >
    <p className="flex flex-wrap items-center gap-2">
      <span className="font-medium">{actionLabel(entry.action)}</span>
      {entry.outcome === 'failure' && <Badge tone="bad">נכשל</Badge>}
    </p>
    <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-muted">
      {/* The code as written, unless the words ARE the code (an action this page has no words for). */}
      {actionLabel(entry.action) !== entry.action && <bdi dir="ltr">{entry.action}</bdi>}
      {entry.reason !== null && <bdi dir="ltr">{entry.reason}</bdi>}
    </p>
    <p className="text-sm">
      {entry.actor === null ? (
        <span className="text-ink-muted">אירוע בלי חשבון</span>
      ) : entry.actor.email === null ? (
        <>
          <span className="text-ink-muted">חשבון שנמחק </span>
          <bdi dir="ltr">{entry.actor.id}</bdi>
        </>
      ) : (
        <Link to={`/admin/users/${entry.actor.id}`} dir="ltr" className={`${LINK} break-all`}>
          {entry.actor.email}
        </Link>
      )}
    </p>
    {entry.target !== null && (
      <p className="text-sm text-ink-muted">
        על {targetLabel(entry.target.type)}{' '}
        {entry.target.type === 'user' ? (
          <Link to={`/admin/users/${entry.target.id}`} dir="ltr" className={`${LINK} break-all`}>
            {entry.target.id}
          </Link>
        ) : (
          <bdi dir="ltr">{entry.target.id}</bdi>
        )}
      </p>
    )}
    {/* Separate items, not one line of text: a Hebrew date, an address and a browser each keep their own
        direction and wrap between them, never inside one. */}
    <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-muted">
      <Moment iso={entry.at} />
      {entry.ip !== null && <bdi dir="ltr">{entry.ip}</bdi>}
      {(entry.browser !== null || entry.os !== null) && (
        <bdi dir="ltr">{[entry.browser, entry.os].filter((part) => part !== null).join(' · ')}</bdi>
      )}
    </p>
  </li>
);
