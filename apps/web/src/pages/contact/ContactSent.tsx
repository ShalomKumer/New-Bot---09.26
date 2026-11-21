import { Link } from 'react-router';
import { buttonClassName, inlineLinkClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Address } from '../../dna/ui/Address.js';
import { CONTACT_SENT } from '../../contact/content.js';
import { CONTACT_SENT_CONVERSATION, MESSAGES_LINK } from '../../conversation/content.js';

export interface ContactSentProps {
  /** The address the answer, if there is one, will go to: the one typed (as the API keeps it) or the account's. */
  readonly address: string;
  /** Whether the writer is signed in: the sentence says "the account's address" then. */
  readonly fromAccount: boolean;
}

/**
 * The ending of the form (docs/design/help-contact.md, round 2): a plain success alert, the address the answer will go to in the
 * highlight, the sentence that promises no time and says what to do about a bot that is running, and one outline button to the help
 * page. No orange: there is no other main act on this page.
 */
export const ContactSent = ({ address, fromAccount }: ContactSentProps) => (
  <>
    <Alert tone="success" silent>
      {CONTACT_SENT.ok}
    </Alert>
    {/* A long address breaks inside itself rather than push the page sideways, and the full stop is joined to it (U+2060): a stop alone on
        the next line is not a sentence's end. */}
    <p className="[overflow-wrap:anywhere]">
      {fromAccount ? CONTACT_SENT.toAccount : CONTACT_SENT.toVisitor}
      <Address>{address}</Address>
      {'\u2060'}.
    </p>
    {fromAccount && (
      <p>
        {CONTACT_SENT_CONVERSATION.before}
        <Link to="/messages" className={inlineLinkClassName}>
          {MESSAGES_LINK}
        </Link>
        {CONTACT_SENT_CONVERSATION.after}
      </p>
    )}
    <p className="text-small text-muted">{CONTACT_SENT.note}</p>
    <Link to="/help" className={buttonClassName('outline', 'w-full')}>
      {CONTACT_SENT.help}
    </Link>
  </>
);
