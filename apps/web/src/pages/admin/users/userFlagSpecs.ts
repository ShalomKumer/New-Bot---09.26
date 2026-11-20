import type { UserStatus } from '@app/shared';
import type { AdminUserSummary } from '../../../api/adminUsersClient.js';
import type { FlagKind } from '../../../dna/ui/feedback/Flag.js';
import { USER_STATUS_LABELS } from './display.js';

/** A flag of a person, as data: the page draws it (rule 20 of docs/design.md: words, an icon and an edge). */
export interface UserFlagSpec {
  readonly key: string;
  readonly kind: FlagKind;
  readonly text: string;
  /** A quiet fact has no icon of its own kind, so it names the one that goes with it. */
  readonly icon?: 'user' | 'shield';
}

/** The kind of a state of the account: suspended is a problem, closing is to be noticed, and active is in order. */
export const STATUS_KINDS: Readonly<Record<UserStatus, FlagKind>> = {
  active: 'ok',
  suspended: 'problem',
  closing: 'notice',
};

/**
 * Only what is out of the ordinary: an active, verified account that has accepted the documents says nothing, so the list is empty
 * for it and the row draws no list at all.
 */
export const userFlagsOf = (user: AdminUserSummary): readonly UserFlagSpec[] => {
  const flags: UserFlagSpec[] = [];
  if (user.status !== 'active') {
    flags.push({
      key: 'status',
      kind: STATUS_KINDS[user.status],
      text: USER_STATUS_LABELS[user.status],
    });
  }
  if (user.role === 'admin')
    flags.push({ key: 'admin', kind: 'quiet', text: 'מנהל', icon: 'user' });
  if (!user.emailVerified) flags.push({ key: 'email', kind: 'notice', text: 'אימייל לא מאומת' });
  if (user.twoFactorEnabled) {
    flags.push({ key: 'two-factor', kind: 'quiet', text: 'אימות דו-שלבי', icon: 'shield' });
  }
  if (!user.legalCurrent) {
    flags.push({ key: 'legal', kind: 'notice', text: 'לא אישר את המסמכים בתוקף' });
  }
  return flags;
};
