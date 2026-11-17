import { useRef } from 'react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useFocusOnMount } from '../../hooks/useFocusOnMount.js';
import { reloadPage } from '../../lib/reloadPage.js';
import { OrPeek } from '../../dna/character/OrPeek.js';
import { OR_ROOM } from '../../dna/character/orRoom.js';
import { DnaRoot } from '../../dna/DnaRoot.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import { QuietLinks } from '../../dna/system/QuietLinks.js';

const TITLE = 'משהו השתבש';

/** Where to go after the page broke: the home page, and the people who can help (docs/design/system-pages.md, round 2). */
const WAYS_OUT = [
  { to: '/', label: 'לדף הבית' },
  { to: '/contact', label: 'יצירת קשר' },
] as const;

/**
 * The page for a crash or a failure the site did not foresee: the card with Or, sad and sinking a little, a sentence and the orange
 * "טעינה מחדש", with quiet links to the home page and to contact. No code, no message and no technical text, whatever broke (iron
 * rule S4): the page does not even receive the error.
 *
 * It stands on its own and has no header: it is what is shown when the page around it could not be, so it must not depend on the
 * signed-in person, the menu or any other part that may be what broke. It is a page of its own - a `main` and one heading, focused
 * when it appears, and the tab says what happened.
 */
export const SomethingWentWrongPage = () => {
  const card = useRef<HTMLDivElement>(null);
  const heading = useFocusOnMount<HTMLHeadingElement>();
  useDocumentTitle(TITLE);

  return (
    <DnaRoot className="flex min-h-dvh items-center justify-center bg-bg px-4 py-(--sp-section) text-ink">
      <main className="w-full max-w-md">
        <div className={`page-arrive ${OR_ROOM}`}>
          <Card ref={card} className="relative">
            <OrPeek scope={card} mood="sad" />
            <h1 ref={heading} tabIndex={-1} className="font-display text-title outline-none">
              {TITLE}
            </h1>
            <p className="text-muted">נסו לטעון את הדף מחדש. אם זה חוזר, כתבו לנו.</p>
            <Button className="w-full" onClick={reloadPage}>
              טעינה מחדש
            </Button>
            <QuietLinks links={WAYS_OUT} />
          </Card>
        </div>
      </main>
    </DnaRoot>
  );
};
