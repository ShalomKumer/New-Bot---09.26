import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { ArrowDownIcon } from '../icons/icons.js';
import { Num } from '../ui/Num.js';
import { SECTION_ID_PREFIX, sectionHeadingId, sectionId, type IndexRow } from './types.js';

export interface DocumentIndexProps {
  /** The heading of each section, in order. */
  readonly headings: readonly string[];
  /** The section being read, from 0. */
  readonly active: number;
  /** A section was chosen in the index: the page marks it at once, without waiting for the reader's place to catch up. */
  readonly onChoose: (index: number) => void;
  /** The word before "N מתוך M" in the bar: a document has "סעיף", the help page "קבוצה". */
  readonly unit?: string;
  /** The name of the navigation, for a screen reader. */
  readonly label?: string;
  /** A picture and a count for each row, instead of the row's number (the help page); omitted for a document. */
  readonly rows?: readonly IndexRow[];
  /** The start of the sections' ids (`section` unless the page holds several documents, each with its own). */
  readonly idPrefix?: string;
  /** Where the page's grid puts the index (its column, its place); the page owns its own width and areas. */
  readonly className?: string;
}

// A target is 44 px (rule 6 of docs/design/legal.md); the one being read is told in three ways, not by colour alone: bold, a tint,
// and a green bar at the start (and `aria-current` for a screen reader).
const LINK =
  'press-motion flex min-h-11 gap-3 rounded-alert border-s-4 border-transparent px-3 py-2 text-label text-muted hover:bg-surface-2 hover:text-ink aria-[current=true]:border-brand aria-[current=true]:bg-surface-2 aria-[current=true]:font-semibold aria-[current=true]:text-ink';
// A numbered row sits on the baseline of its words; a row with a picture is centred on it.
const NUMBERED = 'items-baseline';
const PICTURED = 'items-center';

interface RowContentProps {
  readonly heading: string;
  readonly number: number;
  readonly row: IndexRow | undefined;
}

/**
 * What is inside a row's link: the number of a section and its heading, or - for a group with a picture - the picture, the heading and
 * the count of what is in it. The count is drawn for the eye and left out of the name; its words ("4 שאלות") are said instead, with a
 * space before them so that the name reads "איך זה עובד (4 שאלות)".
 */
const RowContent = ({ heading, number, row }: RowContentProps) =>
  row === undefined ? (
    <>
      <Num>{number}</Num> <span>{heading}</span>
    </>
  ) : (
    <>
      {row.icon}
      <span>{heading}</span>{' '}
      <span aria-hidden="true" className="ms-auto text-caption text-muted">
        <Num>{row.count}</Num>
      </span>
      <span className="sr-only"> ({row.countWords})</span>
    </>
  );

/**
 * The index of a document (docs/design/legal.md, round 1): from a 900 px frame it is a column of 280 px beside the text that stays
 * while the text scrolls, and it scrolls inside itself on a short screen; below it, one bar that stays at the top of the screen,
 * says "סעיף 5 מתוך 16" and the heading, opens to the same list and closes after a choice. It is one list in one `nav`, so a
 * screen reader meets it once. Choosing a section moves focus to its heading, Escape closes the open bar and gives focus back, and
 * so does a Tab out of it. The column has 8 px of room around its links: the list scrolls, and a scrolling box cuts off what is drawn
 * outside it, which would be the focus ring (2.5 px, offset by 3 px).
 */
export const DocumentIndex = ({
  headings,
  active,
  onChoose,
  unit = 'סעיף',
  label = 'תוכן העניינים',
  rows,
  idPrefix = SECTION_ID_PREFIX,
  className = '',
}: DocumentIndexProps) => {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const barButton = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLOListElement>(null);

  // On a short screen the list scrolls inside itself: the section being read is kept in view there, without moving the page.
  useEffect(() => {
    const column = list.current;
    const current = column?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!column || !current || column.clientHeight === 0) return;
    const bottom = current.offsetTop + current.offsetHeight;
    if (current.offsetTop < column.scrollTop) column.scrollTop = current.offsetTop;
    else if (bottom > column.scrollTop + column.clientHeight)
      column.scrollTop = bottom - column.clientHeight;
  }, [active]);

  const choose = (event: MouseEvent<HTMLAnchorElement>, index: number) => {
    // A click that opens the link elsewhere (a new tab, a new window) keeps its own meaning.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    // The router reads a bare hash link as a navigation of its own, so the move happens here.
    event.preventDefault();
    onChoose(index);
    setOpen(false);
    // A heading of its own id (a document's, the help page's), or the one a card carries (`data-section-heading`).
    const heading =
      document.getElementById(sectionHeadingId(index, idPrefix)) ??
      document
        .getElementById(sectionId(index, idPrefix))
        ?.querySelector<HTMLElement>('[data-section-heading]');
    heading?.scrollIntoView?.({ block: 'start' });
    heading?.focus({ preventScroll: true });
  };

  /** Focus went to something outside the index (a Tab past the last link): the open list does not stay over the text. */
  const closeWhenFocusLeaves = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    if (open && next instanceof Node && !event.currentTarget.contains(next)) setOpen(false);
  };

  const closeOnEscape = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || !open) return;
    setOpen(false);
    barButton.current?.focus();
  };

  return (
    <nav
      aria-label={label}
      onKeyDown={closeOnEscape}
      onBlur={closeWhenFocusLeaves}
      className={`sticky top-[65px] z-[5] -mx-4 border-b border-line bg-surface/95 px-4 backdrop-blur min-[900px]:top-[89px] min-[900px]:mx-0 min-[900px]:border-b-0 min-[900px]:bg-transparent min-[900px]:px-0 min-[900px]:backdrop-blur-none ${className}`.trim()}
    >
      <button
        ref={barButton}
        type="button"
        onClick={() => setOpen((now) => !now)}
        aria-expanded={open}
        aria-controls={listId}
        className="flex min-h-12 w-full cursor-pointer items-center gap-3 text-start min-[900px]:hidden"
      >
        <span className="min-w-0 flex-1">
          {/* The space between the two blocks: they are two lines on a screen, but the name of the button is made of their text. */}
          <span className="block text-caption text-muted">
            {unit} <Num>{active + 1}</Num> מתוך <Num>{headings.length}</Num>
          </span>{' '}
          <span className="block truncate text-label font-semibold">{headings[active]}</span>
        </span>
        <ArrowDownIcon className={open ? 'rotate-180' : ''} />
      </button>
      <ol
        ref={list}
        id={listId}
        role="list"
        className={`${open ? 'block' : 'hidden'} absolute inset-x-0 top-full z-[5] max-h-[60dvh] overflow-y-auto border-b border-line bg-surface px-4 py-2 shadow-(--sh-card) min-[900px]:relative min-[900px]:inset-auto min-[900px]:block min-[900px]:max-h-[calc(100dvh-8rem)] min-[900px]:border-b-0 min-[900px]:bg-transparent min-[900px]:p-2 min-[900px]:shadow-none`}
      >
        {headings.map((heading, index) => (
          <li key={index}>
            <a
              href={`#${sectionId(index, idPrefix)}`}
              onClick={(event) => choose(event, index)}
              aria-current={index === active ? 'true' : undefined}
              className={`${LINK} ${rows === undefined ? NUMBERED : PICTURED}`}
            >
              <RowContent heading={heading} number={index + 1} row={rows?.[index]} />
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
};
