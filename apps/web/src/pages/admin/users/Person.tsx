import type { AdminUserDetail } from '../../../api/adminUsersClient.js';
import { RecordNote } from '../../../dna/admin/RecordNote.js';
import { useWideScreen } from '../../../hooks/useWideScreen.js';
import { PersonAccount } from './PersonAccount.js';
import { PersonBots } from './PersonBots.js';
import { PersonConsents } from './PersonConsents.js';
import { PersonEvents } from './PersonEvents.js';
import { PersonNumbers } from './PersonNumbers.js';

/**
 * One person for the operator (docs/design/admin.md, round 2): the account, the bots without their keys, the numbers of those bots (asked
 * for with a button, and recorded), the consents and the latest events. On a wide screen the account is the card at the end and the three lists are a column at the start; on a phone it is one column
 * with the account first. The account comes first in the markup, so a reader meets it first at every width.
 */
export const Person = ({ detail }: { readonly detail: AdminUserDetail }) => {
  const { user, consents, bots, events, truncated } = detail;
  const wide = useWideScreen();

  return (
    <>
      <RecordNote>הצפייה בדף הזה נרשמה ביומן האבטחה.</RecordNote>
      <div
        className={
          wide
            ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,24rem)] items-start gap-5.5'
            : 'flex flex-col gap-5.5'
        }
      >
        <div className={wide ? 'col-start-2 row-start-1 min-w-0' : 'min-w-0'}>
          <PersonAccount user={user} />
        </div>
        <div className={`flex min-w-0 flex-col gap-5.5 ${wide ? 'col-start-1 row-start-1' : ''}`}>
          <PersonBots bots={bots} botCount={user.botCount} truncated={truncated.bots} />
          <PersonNumbers userId={user.id} bots={bots} />
          <PersonConsents consents={consents} truncated={truncated.consents} />
          <PersonEvents userId={user.id} events={events} truncated={truncated.events} />
        </div>
      </div>
    </>
  );
};
