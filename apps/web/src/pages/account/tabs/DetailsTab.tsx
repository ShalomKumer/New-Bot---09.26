import type { AccountSummary } from '../../../api/authClient.js';
import { ACCOUNT_INDEX_LABEL, ACCOUNT_INDEX_UNIT } from '../../../account/tabs.js';
import { IndexedSections } from '../../../dna/document/IndexedSections.js';
import { PasswordSection } from '../PasswordSection.js';
import { ProfileSection } from '../ProfileSection.js';

export interface TabProps {
  readonly summary: AccountSummary;
  /** Whether this tab is the one on show: its index starts again from the first card when it is. */
  readonly selected: boolean;
}

/** The first tab: the name and the address, and the password (docs/design/account.md, round 1). */
export const DetailsTab = ({ summary, selected }: TabProps) => (
  <IndexedSections
    idPrefix="details"
    label={ACCOUNT_INDEX_LABEL}
    unit={ACCOUNT_INDEX_UNIT}
    selected={selected}
    sections={[
      {
        key: 'profile',
        title: 'פרטים',
        content: (
          <ProfileSection
            hasPassword={summary.signIn.password}
            pendingEmail={summary.pendingEmail}
          />
        ),
      },
      {
        key: 'password',
        title: 'סיסמה',
        content: <PasswordSection hasPassword={summary.signIn.password} />,
      },
    ]}
  />
);
