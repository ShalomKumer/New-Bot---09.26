import { Card } from '../../../dna/ui/surfaces/Card.js';
import { JUMP_TARGET, SECTION_HEADING } from '../../../dna/ui/headingStyles.js';
import { HOME_HEADINGS, HOME_SECTION_IDS } from '../../../home/content.js';
import { FaqItem } from './FaqItem.js';
import { homeFaqItems } from './faqItems.js';

/**
 * Questions and answers, one card with a button for each question (docs/design/home.md, "The opening of 2026-12-10"). The questions
 * are the help page's own, picked by `HOME_FAQ_IDS`; the first is open, so a visitor sees what an answer looks like. Only help questions
 * are here: the four facts above it are never behind a click.
 */
export const HomeFaq = () => {
  const items = homeFaqItems();

  return (
    <section
      aria-labelledby={HOME_SECTION_IDS.faq}
      className="mx-auto flex w-full max-w-[760px] flex-col gap-4"
    >
      <h2 id={HOME_SECTION_IDS.faq} tabIndex={-1} className={`${SECTION_HEADING} ${JUMP_TARGET}`}>
        {HOME_HEADINGS.faq}
      </h2>
      <Card className="gap-0 px-6 py-2">
        {items.map((item, index) => (
          <FaqItem key={item.id} item={item} defaultOpen={index === 0} />
        ))}
      </Card>
    </section>
  );
};
