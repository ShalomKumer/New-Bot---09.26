import type { AdminUserSummary } from '../../../api/adminUsersClient.js';
import { PickRow } from '../../../dna/lists/PickRow.js';
import { UserFlags } from './UserFlags.js';

/** The id of the panel that the rows of the list control. */
export const PEOPLE_PANEL_ID = 'people-panel';

/**
 * One person as a row of the wide screen's list (rule 18 of docs/design.md): a button that chooses who the panel shows. It holds words
 * only - the address, the name and the flags that are out of the ordinary. Choosing is not a look at the person and is not recorded.
 */
export const UserPickRow = ({
  user,
  selected,
  onPick,
}: {
  readonly user: AdminUserSummary;
  readonly selected: boolean;
  readonly onPick: () => void;
}) => (
  <PickRow id={`user-${user.id}`} selected={selected} controls={PEOPLE_PANEL_ID} onPick={onPick}>
    <span className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1">
      <bdi dir="ltr" className="break-all text-field font-semibold">
        {user.email}
      </bdi>
      <span className="text-muted">{user.displayName}</span>
    </span>
    <UserFlags user={user} as="inline" />
  </PickRow>
);
