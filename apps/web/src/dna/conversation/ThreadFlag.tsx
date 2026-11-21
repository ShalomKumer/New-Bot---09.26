import type { PersonThreadFlag, SupportThreadFlag } from '@app/shared';
import { PERSON_FLAGS, SUPPORT_FLAGS } from '../../conversation/content.js';
import { BellIcon, CheckIcon, ClockIcon } from '../icons/icons.js';
import { Flag } from '../ui/feedback/Flag.js';

/**
 * What the person's list says of a conversation (rule 20 of docs/design.md, in words and an icon): a new answer is the one to notice,
 * a closed conversation is in order, and waiting and answered are quiet facts. The flag itself is decided by the shared rule
 * (`personThreadFlag`), so the list, the reader and the API's count cannot read the same facts two ways.
 */
export const PersonFlag = ({ flag }: { readonly flag: PersonThreadFlag }) => {
  switch (flag) {
    case 'new_reply':
      return (
        <Flag kind="notice" icon={<BellIcon />}>
          {PERSON_FLAGS.new_reply}
        </Flag>
      );
    case 'closed':
      return <Flag kind="ok">{PERSON_FLAGS.closed}</Flag>;
    case 'answered':
      return (
        <Flag kind="quiet" icon={<CheckIcon />}>
          {PERSON_FLAGS.answered}
        </Flag>
      );
    case 'waiting':
      return (
        <Flag kind="quiet" icon={<ClockIcon />}>
          {PERSON_FLAGS.waiting}
        </Flag>
      );
  }
};

/**
 * What the inbox says of a conversation, as the operator reads it: whose turn it is. A conversation that waits for the support - or that
 * the person opened again - is the one to notice; waiting for the person is quiet; handled is in order.
 */
export const SupportFlag = ({ flag }: { readonly flag: SupportThreadFlag }) => {
  switch (flag) {
    case 'waiting_for_support':
    case 'reopened':
      return (
        <Flag kind="notice" icon={<BellIcon />}>
          {SUPPORT_FLAGS[flag]}
        </Flag>
      );
    case 'handled':
      return <Flag kind="ok">{SUPPORT_FLAGS.handled}</Flag>;
    case 'waiting_for_person':
      return (
        <Flag kind="quiet" icon={<ClockIcon />}>
          {SUPPORT_FLAGS.waiting_for_person}
        </Flag>
      );
  }
};
