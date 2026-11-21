import { Link } from 'react-router';
import { PERSON_THREAD } from '../../conversation/content.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Card } from '../../dna/ui/surfaces/Card.js';

/**
 * Nobody has written to the support yet: what to do and where the answer will be, and the one orange button, because writing is then the
 * only act on the page (docs/design/support-thread.md). A clean card with no character: it is a page about the person's account.
 */
export const EmptyThreads = () => (
  <Card as="section" aria-label={PERSON_THREAD.title} className="items-start">
    <p className="text-lead">{PERSON_THREAD.emptyTitle}</p>
    <p className="text-small text-muted">{PERSON_THREAD.emptyBody}</p>
    <Link to="/contact" className={buttonClassName('primary', 'px-8')}>
      {PERSON_THREAD.newThread}
    </Link>
  </Card>
);
