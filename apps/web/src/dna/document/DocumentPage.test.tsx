import { act, fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp } from '../../test/render.js';
import { DocumentPage, type DocumentPageProps } from './DocumentPage.js';

const SECTIONS = [
  {
    heading: 'מי אנחנו',
    paragraphs: ['האתר מופעל על ידי [שם המפעיל - למילוי], יחיד.', 'פסקה שנייה.'],
  },
  {
    heading: 'מה אסור',
    paragraphs: ['אסור לכם:'],
    bullets: ['להשתמש בלי רשות', 'לפגוע באחרים'],
  },
  { heading: 'לשאלות', paragraphs: ['כתבו לנו.'] },
] as const;

const props = (changes: Partial<DocumentPageProps> = {}): DocumentPageProps => ({
  title: 'תנאי שימוש',
  published: { dateTime: '2026-10-10', label: '10 באוקטובר 2026' },
  notice: 'טיוטה לבדיקת עורך דין.',
  summary: 'כאן כתוב מה המסמך הזה.',
  sections: SECTIONS,
  ...changes,
});

const renderDocument = (changes: Partial<DocumentPageProps> = {}) =>
  renderApp(<DocumentPage {...props(changes)} />);

const index = () => screen.getByRole('navigation', { name: 'תוכן העניינים' });

/** The observer of the page, so a test can say which section crosses the middle of the screen. */
class FakeObserver {
  static all: FakeObserver[] = [];
  readonly seen = new Set<Element>();
  constructor(readonly callback: IntersectionObserverCallback) {
    FakeObserver.all.push(this);
  }
  observe(element: Element) {
    this.seen.add(element);
  }
  unobserve() {}
  disconnect() {
    this.seen.clear();
  }
  takeRecords() {
    return [];
  }
}

const crossing = (id: string, isIntersecting: boolean) => {
  const observer = FakeObserver.all.at(-1);
  const target = document.getElementById(id);
  if (!observer || !target) throw new Error(`no observer or no ${id}`);
  act(() =>
    observer.callback(
      [{ target, isIntersecting } as unknown as IntersectionObserverEntry],
      observer as unknown as IntersectionObserver,
    ),
  );
};

afterEach(() => {
  vi.unstubAllGlobals();
  FakeObserver.all = [];
});

describe('DocumentPage: the head (docs/design/legal.md, round 1)', () => {
  it('has the title as the page’s one heading, the date of the text and the summary', () => {
    renderDocument();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'תנאי שימוש' })).toBeInTheDocument();
    expect(screen.getByText('10 באוקטובר 2026').closest('time')).toHaveAttribute(
      'datetime',
      '2026-10-10',
    );
    expect(screen.getByText('כאן כתוב מה המסמך הזה.')).toBeInTheDocument();
  });

  it('says it is a draft, and explains the mark where there is a blank', () => {
    renderDocument();

    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent('טיוטה לבדיקת עורך דין.');
    expect(notice).toHaveTextContent('פרטים שעוד חסרים מסומנים בצהוב ובסוגריים מרובעים.');
  });

  it('does not explain a mark that is not there: no blank, no line', () => {
    renderDocument({
      sections: [{ heading: 'אחד', paragraphs: ['אין כאן חסר.'] }],
    });

    expect(screen.getByRole('status')).toHaveTextContent('טיוטה לבדיקת עורך דין.');
    expect(screen.queryByText(/מסומנים בצהוב/)).not.toBeInTheDocument();
  });

  it('shows no notice and no mark once the text is final: the brackets stay, as words', () => {
    const { container } = renderDocument({ notice: null });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(container.querySelector('mark')).toBeNull();
    expect(
      screen.getByText(/האתר מופעל על ידי \[שם המפעיל - למילוי\], יחיד\./),
    ).toBeInTheDocument();
  });

  it('shows the summary of the risk disclosure as a serious note: a note, not a sticker', () => {
    renderDocument({ summaryTone: 'serious' });

    expect(screen.getByRole('note')).toHaveTextContent('כאן כתוב מה המסמך הזה.');
  });

  it('has no character on it: the serious zone', () => {
    const { container } = renderDocument();

    expect(container.querySelector('[data-mood]')).toBeNull();
    expect(container.querySelector('.page-arrive')).toBeNull();
  });
});

describe('DocumentPage: the text', () => {
  it('shows every word of every section, a heading per section with its number, a list where there is one', () => {
    renderDocument();

    const headings = screen.getAllByRole('heading', { level: 2 });
    expect(headings.map((h) => h.textContent)).toEqual(['1 מי אנחנו', '2 מה אסור', '3 לשאלות']);
    expect(screen.getByText('פסקה שנייה.')).toBeInTheDocument();
    expect(screen.getByText('כתבו לנו.')).toBeInTheDocument();
    const lists = screen.getAllByRole('list');
    const bullets = lists.find((list) => within(list).queryByText('להשתמש בלי רשות'));
    expect(bullets).toBeDefined();
    expect(within(bullets as HTMLElement).getAllByRole('listitem')).toHaveLength(2);
  });

  it('marks each blank of a draft in butter, brackets inside, and nothing else', () => {
    const { container } = renderDocument();

    const marks = [...container.querySelectorAll('mark')];
    expect(marks.map((mark) => mark.textContent)).toEqual(['[שם המפעיל - למילוי]']);
    expect(marks[0]).toHaveClass('bg-butter', 'text-fixed-ink');
  });

  it('keeps the whole sentence one: the mark does not change a word a screen reader says', () => {
    renderDocument();

    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          element.textContent === 'האתר מופעל על ידי [שם המפעיל - למילוי], יחיד.',
      ),
    ).toBeInTheDocument();
  });

  it('gives every section the id its link points at, and a heading that can take focus', () => {
    renderDocument();

    for (const [i, heading] of SECTIONS.map((s) => s.heading).entries()) {
      expect(document.getElementById(`section-${i + 1}`)).not.toBeNull();
      const h2 = document.getElementById(`section-${i + 1}-heading`);
      expect(h2).toHaveAttribute('tabindex', '-1');
      expect(h2).toHaveTextContent(heading);
    }
  });
});

describe('DocumentPage: the index', () => {
  it('is one navigation with one list, and a link to each section, numbered', () => {
    renderDocument();

    expect(screen.getAllByRole('navigation', { name: 'תוכן העניינים' })).toHaveLength(1);
    const links = within(index()).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '#section-1',
      '#section-2',
      '#section-3',
    ]);
    expect(links.map((link) => link.textContent)).toEqual(['1 מי אנחנו', '2 מה אסור', '3 לשאלות']);
  });

  it('marks the first section as the one being read, with aria-current, and only that one', () => {
    renderDocument();

    const links = within(index()).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual(['true', null, null]);
  });

  it('takes the reader to the section chosen: focus on its heading, the mark moves, the link does not navigate', () => {
    renderDocument();
    const second = within(index()).getByRole('link', { name: /מה אסור/ });

    const notCancelled = fireEvent.click(second);

    expect(notCancelled).toBe(false);
    expect(document.getElementById('section-2-heading')).toHaveFocus();
    expect(second).toHaveAttribute('aria-current', 'true');
    expect(within(index()).getByRole('link', { name: /מי אנחנו/ })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('leaves a click that opens the link elsewhere to the browser', () => {
    renderDocument();
    const second = within(index()).getByRole('link', { name: /מה אסור/ });

    const notCancelled = fireEvent.click(second, { ctrlKey: true });

    expect(notCancelled).toBe(true);
    expect(second).not.toHaveAttribute('aria-current');
  });

  it('is reached from the keyboard: Tab goes through the links and Enter takes the reader to the section', async () => {
    renderDocument();
    const second = within(index()).getByRole('link', { name: /מה אסור/ });
    second.focus();

    await userEvent.keyboard('{Enter}');

    expect(document.getElementById('section-2-heading')).toHaveFocus();
  });
});

describe('DocumentPage: the bar of a phone', () => {
  const bar = () => within(index()).getByRole('button', { name: /סעיף/ });

  it('says where the reader is, "סעיף 1 מתוך 3" and the heading, and is closed', () => {
    renderDocument();

    expect(bar()).toHaveTextContent('סעיף 1 מתוך 3');
    expect(bar()).toHaveTextContent('מי אנחנו');
    expect(bar()).toHaveAttribute('aria-expanded', 'false');
    expect(within(index()).getByRole('list')).toHaveClass('hidden');
  });

  it('opens to the same list, and closes after a choice', async () => {
    renderDocument();

    await userEvent.click(bar());
    expect(bar()).toHaveAttribute('aria-expanded', 'true');
    expect(within(index()).getByRole('list')).toHaveClass('block');
    await userEvent.click(within(index()).getByRole('link', { name: /לשאלות/ }));

    expect(bar()).toHaveAttribute('aria-expanded', 'false');
    expect(bar()).toHaveTextContent('סעיף 3 מתוך 3');
    expect(bar()).toHaveTextContent('לשאלות');
  });

  it('closes on Escape and gives focus back to the bar', async () => {
    renderDocument();
    await userEvent.click(bar());
    within(index())
      .getByRole('link', { name: /מי אנחנו/ })
      .focus();

    await userEvent.keyboard('{Escape}');

    expect(bar()).toHaveAttribute('aria-expanded', 'false');
    expect(bar()).toHaveFocus();
  });

  it('does nothing on Escape when it is already closed', async () => {
    renderDocument();
    within(index())
      .getByRole('link', { name: /מי אנחנו/ })
      .focus();

    await userEvent.keyboard('{Escape}');

    expect(bar()).not.toHaveFocus();
  });

  it('closes when focus goes to something outside the index, and not while it moves between its own links', async () => {
    renderApp(
      <>
        <DocumentPage {...props()} />
        <button type="button">מחוץ לאינדקס</button>
      </>,
    );
    await userEvent.click(bar());
    const links = within(index()).getAllByRole('link');
    act(() => links[0]?.focus());
    act(() => links[1]?.focus());
    expect(bar()).toHaveAttribute('aria-expanded', 'true');

    act(() => screen.getByRole('button', { name: 'מחוץ לאינדקס' }).focus());

    expect(bar()).toHaveAttribute('aria-expanded', 'false');
  });

  it('leaves 8 px around the links of the column, so the scrolling box does not cut off their focus ring', () => {
    renderDocument();

    expect(within(index()).getByRole('list')).toHaveClass('min-[900px]:p-2');
  });

  it('is a target of 44 px or more', () => {
    renderDocument();

    expect(bar()).toHaveClass('min-h-12');
    for (const link of within(index()).getAllByRole('link')) expect(link).toHaveClass('min-h-11');
  });
});

describe('DocumentPage: following the reader', () => {
  it('marks the section that crosses the middle of the screen, and the earlier one again when the reader goes back', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    renderDocument();
    const marked = () =>
      within(index())
        .getAllByRole('link')
        .findIndex((link) => link.getAttribute('aria-current') === 'true');

    crossing('section-2', true);
    expect(marked()).toBe(1);
    crossing('section-3', true);
    crossing('section-2', false);
    expect(marked()).toBe(2);
    crossing('section-2', true);
    crossing('section-3', false);
    expect(marked()).toBe(1);
  });

  it('keeps the last section marked while none crosses the line (above the first, below the last)', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    renderDocument();

    crossing('section-3', true);
    crossing('section-3', false);

    expect(within(index()).getByRole('link', { name: /לשאלות/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('watches every section, and stops when the page goes', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    const { unmount } = renderDocument();
    const observer = FakeObserver.all.at(-1) as FakeObserver;

    expect(observer.seen.size).toBe(3);
    unmount();

    expect(observer.seen.size).toBe(0);
  });

  it('works without an observer (a browser that has none): the first section stays marked', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    renderDocument();

    expect(within(index()).getByRole('link', { name: /מי אנחנו/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });
});

describe('DocumentPage: one document replaces another (the router keeps the component mounted)', () => {
  const Switching = () => {
    const [other, setOther] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOther(true)}>
          למסמך אחר
        </button>
        <DocumentPage
          {...props(
            other
              ? {
                  title: 'מסמך אחר',
                  sections: [
                    { heading: 'ראשון אחר', paragraphs: ['טקסט.'] },
                    { heading: 'שני אחר', paragraphs: ['עוד טקסט.'] },
                  ],
                }
              : {},
          )}
        />
      </>
    );
  };

  it('starts the reader at the first section of the new document, not at the place the old one was left', async () => {
    renderApp(<Switching />);
    await userEvent.click(within(index()).getByRole('link', { name: /לשאלות/ }));
    expect(within(index()).getByRole('button', { name: /סעיף 3 מתוך 3/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'למסמך אחר' }));

    expect(within(index()).getByRole('button', { name: /סעיף 1 מתוך 2/ })).toHaveTextContent(
      'ראשון אחר',
    );
    const links = within(index()).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual(['true', null]);
  });
});
