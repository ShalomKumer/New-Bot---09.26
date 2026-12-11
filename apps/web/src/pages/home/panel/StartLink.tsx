import { Link } from 'react-router';
import { buttonClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { HOME_START } from '../../../home/panelContent.js';

/**
 * The way from the home of a person with no bots to the strategies: "התחברות לאסטרטגיה". It is on the home twice - the orange one by the greeting, the
 * page's one filled button, and the outlined one inside the empty table - so it takes its look from the caller (rule 9 of docs/design.md: one orange
 * button for a screen). While documents wait the strategies are closed (`RequireVerified`): the page leaves it out and the documents' button in
 * the note is the one orange.
 */
export const StartLink = ({ variant }: { readonly variant: 'primary' | 'outline' }) => (
  <Link to="/strategies" className={buttonClassName(variant, 'px-8')}>
    {HOME_START}
  </Link>
);
