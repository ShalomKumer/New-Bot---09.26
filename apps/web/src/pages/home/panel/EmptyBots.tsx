import { Link } from 'react-router';
import { buttonClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Card } from '../../../dna/ui/surfaces/Card.js';
import { PANEL_EMPTY } from '../../../home/panelContent.js';

/**
 * A person with no bots yet: a clean card with the first step, "לאסטרטגיות", as the one orange button of the page. While documents
 * wait the strategies are closed (`RequireVerified`), so the card says only that there are no bots: the way forward is the documents'
 * button in the note above it, and a second orange button, or a link to a door that is shut, would only confuse.
 */
export const EmptyBots = ({ documentsPending }: { readonly documentsPending: boolean }) => (
  <Card className="items-start">
    <p>{PANEL_EMPTY.none}</p>
    {!documentsPending && (
      <>
        <p className="text-small text-muted">{PANEL_EMPTY.ready}</p>
        <Link to="/strategies" className={buttonClassName('primary', 'px-8')}>
          {PANEL_EMPTY.toStrategies}
        </Link>
      </>
    )}
  </Card>
);
