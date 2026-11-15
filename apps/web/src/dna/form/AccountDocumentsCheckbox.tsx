import { Fragment } from 'react';
import type { AccountLegalDocument } from '@app/shared';
import { ACCOUNT_DOCUMENT_NAMES } from '../../lib/legalPaths.js';
import { Checkbox, type CheckboxProps } from '../ui/fields/Checkbox.js';
import { LegalLink } from './LegalLink.js';

export interface AccountDocumentsCheckboxProps extends Omit<CheckboxProps, 'label' | 'type'> {
  /** The documents this box agrees to - at registration both, later only the ones that changed. */
  readonly documents: readonly AccountLegalDocument[];
}

/**
 * "I have read and agree to the terms and the privacy policy, and I am 18 or older." One box for the documents of the account, with a
 * link to each (another tab, so the form keeps what was typed). Where it sits Or looks straight ahead, not at the box (rule 2).
 */
export const AccountDocumentsCheckbox = ({ documents, ...rest }: AccountDocumentsCheckboxProps) => (
  <Checkbox
    {...rest}
    label={
      <>
        קראתי ואני מסכים/ה{' '}
        {documents.map((document, index) => (
          // A fragment, not a span: the space around "וכן" is then the label's own text, which a screen reader keeps.
          <Fragment key={document}>
            {index > 0 && ' וכן '}ל
            <LegalLink document={document}>{ACCOUNT_DOCUMENT_NAMES[document]}</LegalLink>
          </Fragment>
        ))}
        , ואני בן/בת 18 או יותר.
      </>
    }
  />
);
