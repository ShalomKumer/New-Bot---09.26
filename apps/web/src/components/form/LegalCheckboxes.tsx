import type { AccountLegalDocument } from '@app/shared';
import { ACCOUNT_DOCUMENT_NAMES } from '../../lib/legalPaths.js';
import { Checkbox, type CheckboxProps } from '../ui/Checkbox.js';
import { LegalLink } from '../layout/LegalLink.js';

type BoxProps = Omit<CheckboxProps, 'label' | 'type'>;

export interface AccountDocumentsCheckboxProps extends BoxProps {
  /** The documents this box agrees to - at registration both, later only the ones that changed. */
  readonly documents: readonly AccountLegalDocument[];
}

/**
 * "I have read and agree to the terms and the privacy policy, and I am 18 or older." One box for the
 * documents of the account, with a link to each (another tab, so the form keeps what was typed).
 */
export const AccountDocumentsCheckbox = ({ documents, ...rest }: AccountDocumentsCheckboxProps) => (
  <Checkbox
    {...rest}
    label={
      <>
        קראתי ואני מסכים/ה{' '}
        {documents.map((document, index) => (
          <span key={document}>
            {index > 0 && ' וכן '}ל
            <LegalLink document={document}>{ACCOUNT_DOCUMENT_NAMES[document]}</LegalLink>
          </span>
        ))}
        , ואני בן/בת 18 או יותר.
      </>
    }
  />
);

/** The box on the screen that starts a bot: the risk of losing the money is read and understood, for THIS bot. */
export const RiskCheckbox = (props: BoxProps) => (
  <Checkbox
    {...props}
    label={
      <>
        קראתי את <LegalLink document="risk">גילוי הסיכונים</LegalLink> ואני מבין/ה שאני עלול/ה
        להפסיד את כל הכסף שבחשבון המסחר.
      </>
    }
  />
);
