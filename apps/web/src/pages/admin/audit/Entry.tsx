import { Link } from 'react-router';
import type { AdminAuditEntry } from '../../../api/adminAuditClient.js';
import { inlineLinkClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { Moment } from '../../../dna/ui/Moment.js';
import { actionLabel, targetLabel } from './display.js';

// What happened comes first in the markup, so a screen reader hears it first; on a wide screen the three parts are columns in the order
// the operator reads them: when and from where, what happened, and who (docs/design/admin.md, "The security log").
const COLUMN = 'flex min-w-0 flex-col gap-1.5';

/**
 * One entry of the security log as a row (rule 19 of docs/design.md): what happened, who did it and to whom, and when and from where. A
 * row has no panel because it already holds everything it has. It is not in the tab order but can take the focus: after "load more"
 * the first new entry gets it.
 */
export const Entry = ({ entry }: { readonly entry: AdminAuditEntry }) => (
  <li
    id={`entry-${entry.id}`}
    tabIndex={-1}
    className="grid gap-x-6 gap-y-3 px-5 py-4 focus-visible:outline-offset-[-4px] min-[720px]:grid-cols-[13rem_minmax(0,1fr)_minmax(0,1fr)]"
  >
    <div className={`${COLUMN} min-[720px]:col-start-2 min-[720px]:row-start-1`}>
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{actionLabel(entry.action)}</span>
        {entry.outcome === 'failure' && <Flag kind="problem">נכשל</Flag>}
      </p>
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-small text-muted">
        {/* The code as written, unless the words ARE the code (an action this page has no words for). */}
        {actionLabel(entry.action) !== entry.action && <bdi dir="ltr">{entry.action}</bdi>}
        {entry.reason !== null && <bdi dir="ltr">{entry.reason}</bdi>}
      </p>
    </div>

    <div className={`${COLUMN} min-[720px]:col-start-3 min-[720px]:row-start-1`}>
      <p className="text-small">
        {entry.actor === null ? (
          <span className="text-muted">אירוע בלי חשבון</span>
        ) : entry.actor.email === null ? (
          <>
            <span className="text-muted">חשבון שנמחק </span>
            <bdi dir="ltr">{entry.actor.id}</bdi>
          </>
        ) : (
          <Link
            to={`/admin/users/${entry.actor.id}`}
            dir="ltr"
            className={`${inlineLinkClassName} break-all`}
          >
            {entry.actor.email}
          </Link>
        )}
      </p>
      {entry.target !== null && (
        <p className="text-small text-muted">
          על {targetLabel(entry.target.type)}{' '}
          {entry.target.type === 'user' ? (
            <Link
              to={`/admin/users/${entry.target.id}`}
              dir="ltr"
              className={`${inlineLinkClassName} break-all`}
            >
              {entry.target.id}
            </Link>
          ) : (
            <bdi dir="ltr">{entry.target.id}</bdi>
          )}
        </p>
      )}
    </div>

    {/* Separate items, not one line of text: a Hebrew date, an address and a browser each keep their own
        direction and wrap between them, never inside one. */}
    <p
      className={`${COLUMN} items-start text-small text-muted min-[720px]:col-start-1 min-[720px]:row-start-1`}
    >
      <Moment iso={entry.at} />
      {entry.ip !== null && <bdi dir="ltr">{entry.ip}</bdi>}
      {(entry.browser !== null || entry.os !== null) && (
        <bdi dir="ltr">{[entry.browser, entry.os].filter((part) => part !== null).join(' · ')}</bdi>
      )}
    </p>
  </li>
);
