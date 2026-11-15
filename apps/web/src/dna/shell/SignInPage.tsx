import { PageShell } from './PageShell.js';
import { SignInCard, type SignInCardProps } from './SignInCard.js';

/**
 * A page of the sign-in kind: the shell and, in its middle, the card with Or. The eight pages of `docs/design/auth.md` are built
 * from this one component, so they cannot drift apart.
 */
export const SignInPage = ({
  documentTitle,
  ...card
}: SignInCardProps & { readonly documentTitle?: string | undefined }) => (
  <PageShell title={card.title} documentTitle={documentTitle}>
    <SignInCard {...card} />
  </PageShell>
);
