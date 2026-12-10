import { useId, useState } from 'react';
import { Link } from 'react-router';
import { ArrowDownIcon } from '../../../dna/icons/icons.js';
import { textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import type { HelpItem } from '../../../help/content.js';
import { visitorLinks } from './faqItems.js';

/**
 * One question of the home page's list: a button in a heading that says whether its answer is open, and the answer under it. The
 * answer is the help page's own text; its links are only those a visitor can open. Closed, the answer is `hidden`, so it is neither
 * seen nor read; a click, Enter or Space opens it, and the arrow turns over. Each item opens on its own, so a person can read two.
 */
export const FaqItem = ({
  item,
  defaultOpen = false,
}: {
  readonly item: HelpItem;
  readonly defaultOpen?: boolean;
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const base = useId();
  const buttonId = `${base}-question`;
  const answerId = `${base}-answer`;
  const links = visitorLinks(item);

  return (
    <div className="border-t border-line first:border-t-0">
      <h3>
        <button
          id={buttonId}
          type="button"
          aria-expanded={open}
          aria-controls={answerId}
          onClick={() => setOpen(!open)}
          className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-4 rounded-field py-3 text-start text-field font-semibold"
        >
          <span>{item.question}</span>
          <ArrowDownIcon className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      <div
        id={answerId}
        role="region"
        aria-labelledby={buttonId}
        hidden={!open}
        className="flex flex-col gap-2.5 pb-5"
      >
        {item.answer.map((paragraph) => (
          <p key={paragraph} className="leading-7">
            {paragraph}
          </p>
        ))}
        {links.length > 0 && (
          <ul role="list" className="-ms-2.5 flex flex-wrap gap-x-3.5">
            {links.map((link) => (
              <li key={link.to}>
                <Link to={link.to} className={textActionClassName('link')}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
