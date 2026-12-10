import { HOME_FACTS, HOME_HEADINGS, HOME_SECTION_IDS } from '../../../home/content.js';
import { CARD_HEADING, JUMP_TARGET, SECTION_HEADING } from '../../../dna/ui/headingStyles.js';

/**
 * What a person should know before they sign up, in four clean straight cards: they speak of money and loss, so nothing on them
 * leans or is taped (docs/design.md, rule 1). Two columns from 720 px.
 */
export const FactCards = () => (
  <section aria-labelledby={HOME_SECTION_IDS.facts} className="flex flex-col gap-4">
    <h2 id={HOME_SECTION_IDS.facts} tabIndex={-1} className={`${SECTION_HEADING} ${JUMP_TARGET}`}>
      {HOME_HEADINGS.facts}
    </h2>
    <ul role="list" className="grid gap-3.5 min-[720px]:grid-cols-2">
      {HOME_FACTS.map((fact) => (
        <li
          key={fact.id}
          className="flex flex-col gap-1.5 rounded-card border border-line bg-surface p-4.5"
        >
          <h3 className={CARD_HEADING}>{fact.title}</h3>
          <p className="leading-7 text-muted">{fact.text}</p>
        </li>
      ))}
    </ul>
  </section>
);
