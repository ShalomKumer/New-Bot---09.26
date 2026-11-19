import { ACCOUNT_INDEX_LABEL, ACCOUNT_INDEX_UNIT } from '../../../account/tabs.js';
import { IndexedSections } from '../../../dna/document/IndexedSections.js';
import { DeleteAccountSection } from '../DeleteAccountSection.js';
import { PersonalDataSection } from '../PersonalDataSection.js';
import type { TabProps } from './DetailsTab.js';

/** The third tab: the copy of one's data, and the deletion - the farthest from the password, so it is hard to press by mistake. */
export const DataTab = ({ selected }: Pick<TabProps, 'selected'>) => (
  <IndexedSections
    idPrefix="data"
    label={ACCOUNT_INDEX_LABEL}
    unit={ACCOUNT_INDEX_UNIT}
    selected={selected}
    sections={[
      { key: 'data', title: 'המידע שלי', content: <PersonalDataSection /> },
      { key: 'deletion', title: 'מחיקת החשבון', content: <DeleteAccountSection /> },
    ]}
  />
);
