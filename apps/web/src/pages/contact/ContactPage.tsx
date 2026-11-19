import { CONTACT_TITLE } from '../../contact/content.js';
import { CardPage } from '../../dna/shell/CardPage.js';
import { SignInPage } from '../../dna/shell/SignInPage.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { ContactForm } from './ContactForm.js';
import { ContactSent } from './ContactSent.js';
import { useContactPage } from './useContactPage.js';

/**
 * Writing to the operator - open to everyone, because the people who most need to write cannot sign in. A signed-in account sends no
 * address (the answer goes to the one on the account); a visitor types one, and the page says plainly that nobody proved it is theirs.
 *
 * The page is the sign-in card with Or peeking over it (docs/design/help-contact.md, round 2, and rule 6): Or is calm while the person
 * writes, sad on a mistake or a refusal, and smiles with one small hop when the message is sent - never about money. The card is the
 * same element before and after the sending, so Or's smile plays inside it and the card does not arrive again. While the session is
 * checked the card holds the icon and the word, with no character: a form for a visitor must not be offered to an account.
 */
export const ContactPage = () => {
  const page = useContactPage();

  if (page.loading) {
    return (
      <CardPage title={CONTACT_TITLE}>
        <LoadingState />
      </CardPage>
    );
  }

  return (
    <SignInPage
      title={CONTACT_TITLE}
      mood={page.sent ? 'happy' : page.failed ? 'sad' : 'calm'}
      pulse={page.failures}
    >
      {page.sent ? (
        <ContactSent
          address={page.user === null ? page.email.trim().toLowerCase() : page.user.email}
          fromAccount={page.user !== null}
        />
      ) : (
        <ContactForm {...page} />
      )}
    </SignInPage>
  );
};
