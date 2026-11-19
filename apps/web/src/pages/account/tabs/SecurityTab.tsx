import { ACCOUNT_INDEX_LABEL, ACCOUNT_INDEX_UNIT } from '../../../account/tabs.js';
import { IndexedSections } from '../../../dna/document/IndexedSections.js';
import { SessionsSection } from '../SessionsSection.js';
import { TwoFactorSection } from '../TwoFactorSection.js';
import type { TabProps } from './DetailsTab.js';

/** The second tab: two-factor with its backup codes, and the devices signed in. */
export const SecurityTab = ({ summary, selected }: TabProps) => (
  <IndexedSections
    idPrefix="security"
    label={ACCOUNT_INDEX_LABEL}
    unit={ACCOUNT_INDEX_UNIT}
    selected={selected}
    sections={[
      {
        key: 'two-factor',
        title: 'אימות דו-שלבי',
        content: (
          <TwoFactorSection
            hasPassword={summary.signIn.password}
            backupCodesLeft={summary.backupCodesLeft}
          />
        ),
      },
      { key: 'devices', title: 'מכשירים מחוברים', content: <SessionsSection /> },
    ]}
  />
);
