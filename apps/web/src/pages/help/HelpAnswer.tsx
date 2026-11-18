import { Link } from 'react-router';
import { AlertTriangleIcon } from '../../dna/icons/icons.js';
import { textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import type { HelpItem } from '../../help/content.js';

export interface HelpAnswerProps {
  readonly item: HelpItem;
  /** An answer about risk, money or the law: it wears the serious zone's mark (rule 5 of docs/design/help-contact.md). */
  readonly serious: boolean;
}

// A hairline between the questions of a card; an answer about risk has a thicker edge in `line-strong` and the warning icon before its
// question, and no colour of its own, no tape, no tilt and no character.
const PLAIN = 'border-t border-line py-5 first:border-t-0';
const SERIOUS = 'my-3.5 rounded-alert border-[1.5px] border-line-strong px-5 py-4.5';

/**
 * One question and its answer, open on the page: the question is an `h3`, its paragraphs follow, and under them the links the answer
 * carries, each with a 44 px target. Nothing is behind a click, so the browser's own search finds every word.
 */
export const HelpAnswer = ({ item, serious }: HelpAnswerProps) => (
  <article className={`flex flex-col gap-2.5 ${serious ? SERIOUS : PLAIN}`}>
    <h3 className="flex items-center gap-2.5 text-lead font-semibold">
      {serious && <AlertTriangleIcon className="flex-none" />}
      <span>{item.question}</span>
    </h3>
    {item.answer.map((paragraph) => (
      <p key={paragraph} className="leading-(--lh-read)">
        {paragraph}
      </p>
    ))}
    {item.links !== undefined && (
      <ul role="list" className="-ms-2.5 flex flex-wrap gap-x-3.5">
        {item.links.map((link) => (
          <li key={link.to}>
            <Link to={link.to} className={textActionClassName('link')}>
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    )}
  </article>
);
