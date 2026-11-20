import type { ReactNode } from 'react';
import type { AdminUserSummary } from '../../../api/adminUsersClient.js';
import { ShieldIcon, UserIcon } from '../../../dna/icons/icons.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { userFlagsOf, type UserFlagSpec } from './userFlagSpecs.js';

const ICONS: Record<NonNullable<UserFlagSpec['icon']>, ReactNode> = {
  user: <UserIcon />,
  shield: <ShieldIcon />,
};

/** One flag of a person: words, the icon of its kind (or its own, for a quiet fact) and the edge of its kind. */
const flagOf = (spec: UserFlagSpec): ReactNode => (
  <Flag kind={spec.kind} icon={spec.icon === undefined ? undefined : ICONS[spec.icon]}>
    {spec.text}
  </Flag>
);

/**
 * The flags of a person. `list` is a list of its own (a row of the phone's list, a block of the panel); `inline` is spans, for the inside
 * of a button, which holds words and no list. Nothing is drawn for an account with no flag.
 */
export const UserFlags = ({
  user,
  as,
}: {
  readonly user: AdminUserSummary;
  readonly as: 'list' | 'inline';
}) => {
  const flags = userFlagsOf(user);
  if (flags.length === 0) return null;

  return as === 'list' ? (
    <ul role="list" className="flex flex-wrap gap-2">
      {flags.map((spec) => (
        <li key={spec.key}>{flagOf(spec)}</li>
      ))}
    </ul>
  ) : (
    <span className="flex flex-wrap gap-1.5">
      {flags.map((spec) => (
        <span key={spec.key}>{flagOf(spec)}</span>
      ))}
    </span>
  );
};
