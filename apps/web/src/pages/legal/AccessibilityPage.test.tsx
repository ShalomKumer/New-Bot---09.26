import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ACCESSIBILITY, ACCESSIBILITY_VERSION } from '../../legal/accessibility.js';
import { splitDraftBlanks } from '../../lib/draftBlanks.js';
import { renderApp } from '../../test/render.js';
import { AccessibilityPage } from './AccessibilityPage.js';

const textsOf = (): string[] => [
  ACCESSIBILITY.summary,
  ...ACCESSIBILITY.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? [])]),
];

describe('AccessibilityPage (iron rule A6, docs/design/legal.md round 4)', () => {
  it('has the statement as the page’s one heading, and a heading and a number for each of its seven sections', () => {
    renderApp(<AccessibilityPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'הצהרת נגישות' })).toBeInTheDocument();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual([
      '1 המחויבות שלנו',
      '2 התקן שהאתר מכוון אליו',
      '3 מה עשינו',
      '4 מגבלות ידועות',
      '5 פנייה בנושא נגישות',
      '6 איך כדאי לפנות',
      '7 עדכון ההצהרה',
    ]);
  });

  it('shows every word of the statement, none behind a click', () => {
    const { container } = renderApp(<AccessibilityPage />);

    const shown = container.querySelector('main')?.textContent ?? '';
    for (const text of textsOf()) expect(shown).toContain(text);
  });

  it('is a draft: the notice, the line that explains the mark, and every blank of the text in butter, no more and no less', () => {
    const { container } = renderApp(<AccessibilityPage />);

    expect(screen.getByRole('status')).toHaveTextContent('טיוטה לבדיקת עורך דין');
    expect(screen.getByRole('status')).toHaveTextContent('מסומנים בצהוב ובסוגריים מרובעים');
    const blanks = textsOf().flatMap((text) =>
      splitDraftBlanks(text)
        .filter((part) => part.blank)
        .map((part) => part.text),
    );
    expect(blanks.length).toBeGreaterThan(8);
    expect([...container.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual(blanks);
  });

  it('leaves the coordinator’s details empty for the operator: not one invented name, address or number', () => {
    renderApp(<AccessibilityPage />);

    const contact = screen
      .getByRole('heading', { level: 2, name: /פנייה בנושא נגישות/ })
      .closest('section') as HTMLElement;
    const items = within(contact)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(items).toEqual([
      'רכז הנגישות: [שם רכז הנגישות - למילוי]',
      'דוא"ל: [כתובת דוא"ל לפניות נגישות - למילוי]',
      'טלפון: [מספר טלפון - למילוי]',
      'כתובת למשלוח דואר: [כתובת - למילוי]',
    ]);
  });

  it('says which version it is, as a date a person can read', () => {
    renderApp(<AccessibilityPage />);

    const time = screen.getByText('18 בנובמבר 2026');
    expect(time.tagName).toBe('TIME');
    expect(time).toHaveAttribute('dateTime', ACCESSIBILITY_VERSION);
  });

  it('has an index with a link to each section, one navigation, and no character', () => {
    const { container } = renderApp(<AccessibilityPage />);

    const nav = screen.getByRole('navigation', { name: 'תוכן העניינים' });
    expect(within(nav).getAllByRole('link')).toHaveLength(7);
    expect(container.querySelector('[data-mood]')).toBeNull();
  });

  it('puts the title in the tab', () => {
    renderApp(<AccessibilityPage />);

    expect(globalThis.document.title).toContain('הצהרת נגישות');
  });
});
