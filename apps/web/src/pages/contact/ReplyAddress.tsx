import { Link } from 'react-router';
import type { User } from '../../api/authClient.js';
import { MailIcon } from '../../dna/icons/icons.js';
import { inlineLinkClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Address } from '../../dna/ui/Address.js';
import { CONTACT_REPLY } from '../../contact/content.js';

/**
 * Where the answer goes for a signed-in person, who types no address: the one on the account, in the highlight of every address the
 * site acts on (rule 5 of docs/design/auth.md). An address that was never verified is a note of its own with a letter icon, because the
 * answer may go to an address that is not theirs (rule 4 of that document): a real consequence is not a line of small grey text.
 */
export const ReplyAddress = ({ user }: { readonly user: User }) => (
  <>
    <p className="text-small text-muted">
      {CONTACT_REPLY.before}
      <Address>{user.email}</Address>
      {CONTACT_REPLY.after}
    </p>
    {!user.emailVerified && (
      <Alert tone="info" icon={MailIcon} silent>
        {CONTACT_REPLY.unverified.before}
        <Link to="/verify-email" className={inlineLinkClassName}>
          {CONTACT_REPLY.unverified.link}
        </Link>
        {CONTACT_REPLY.unverified.after}
      </Alert>
    )}
  </>
);
