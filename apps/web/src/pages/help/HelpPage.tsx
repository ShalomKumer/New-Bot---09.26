import { useSectionInView } from '../../dna/document/useSectionInView.js';
import { PageShell } from '../../dna/shell/PageShell.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { HELP_GROUPS, HELP_NOTICE, HELP_STOP } from '../../help/content.js';
import { HELP_TITLE } from '../../help/pageContent.js';
import { HelpEndCard } from './HelpEndCard.js';
import { HelpGroups } from './HelpGroups.js';
import { HelpIndex } from './HelpIndex.js';
import { StopBox } from './StopBox.js';

/**
 * Questions and answers, open to everyone: the people who need them most are often the ones who cannot sign in. The page is the one
 * approved in docs/design/help-contact.md: the title and the draft notice, the answer for when everything goes wrong in the serious
 * zone's note, the index of the groups beside the text (a bar on a phone) with every answer open, and at the end the card that leads to
 * the contact page, with Or. It asks the API nothing.
 */
export const HelpPage = () => (
  <PageShell title={HELP_TITLE}>
    <div className="flex max-w-3xl flex-col gap-4 pb-8">
      {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
      <h1 tabIndex={-1} className="font-display text-display outline-none">
        {HELP_TITLE}
      </h1>
      {HELP_NOTICE !== null && <Alert tone="info">{HELP_NOTICE}</Alert>}
    </div>
    <HelpBody />
    <HelpEndCard />
  </PageShell>
);

/**
 * The grid of the stop box, the index and the text, and the reader's place that joins the index to the text. The place changes as the
 * reader scrolls, so it lives here and not above: only the index is drawn again for it, never the text. From 900 px the index (252 px)
 * is a column of its own beside the stop box and the text and stays while they scroll; below it the order is the order of the page - the
 * stop box, the bar of the index, the text - and the bar stays at the top of the screen. The grid is never a scroll container, or the
 * index could not stay (`position: sticky`); `data-document` is what the stylesheet of the documents finds the page by.
 */
const HelpBody = () => {
  const [active, setActive] = useSectionInView(HELP_GROUPS.length);

  return (
    <div
      data-document
      className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 min-[900px]:grid-cols-[252px_minmax(0,1fr)] min-[900px]:grid-rows-[auto_1fr] min-[900px]:gap-x-11 min-[900px]:gap-y-8 min-[900px]:[grid-template-areas:'idx_stop'_'idx_text']"
    >
      <StopBox item={HELP_STOP} className="min-[900px]:[grid-area:stop]" />
      <HelpIndex active={active} onChoose={setActive} className="min-[900px]:[grid-area:idx]" />
      <HelpGroups className="min-[900px]:[grid-area:text]" />
    </div>
  );
};
