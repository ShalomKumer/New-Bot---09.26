import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { InfoCircleIcon, KeyIcon } from '../icons/icons.js';
import { DocumentIndex, type DocumentIndexProps } from './DocumentIndex.js';

// The options of the index that the help page uses and a document does not: the word before the count, the name of the navigation,
// a picture and a count in each row, and the place the page's grid gives it. What a document gets with none of them is pinned by
// `DocumentPage.test.tsx`, which passes unchanged.

const HEADINGS = ['איך זה עובד', 'בוטים ומפתחות', 'פרטיות'];

const rows: DocumentIndexProps['rows'] = [
  { icon: <InfoCircleIcon />, count: 4, countWords: '4 שאלות' },
  { icon: <KeyIcon />, count: 3, countWords: '3 שאלות' },
  { icon: <InfoCircleIcon />, count: 1, countWords: 'שאלה אחת' },
];

const renderIndex = (props: Partial<DocumentIndexProps> = {}) =>
  render(<DocumentIndex headings={HEADINGS} active={1} onChoose={vi.fn()} {...props} />);

describe('DocumentIndex, with the options of the help page', () => {
  it('says the word it is given before the count, and the navigation has the name it is given', () => {
    renderIndex({ unit: 'קבוצה', label: 'קבוצות העזרה' });

    const nav = screen.getByRole('navigation', { name: 'קבוצות העזרה' });
    expect(within(nav).getByRole('button')).toHaveTextContent('קבוצה 2 מתוך 3');
    expect(screen.queryByRole('navigation', { name: 'תוכן העניינים' })).not.toBeInTheDocument();
  });

  it('keeps the words of a document when it is given none: "סעיף" and "תוכן העניינים"', () => {
    renderIndex();

    const nav = screen.getByRole('navigation', { name: 'תוכן העניינים' });
    expect(within(nav).getByRole('button')).toHaveTextContent('סעיף 2 מתוך 3');
  });

  it('names the bar with a space between the count and the heading, never "מתוך 3בוטים" (the name is made of the text of two blocks)', () => {
    renderIndex({ unit: 'קבוצה' });

    expect(
      screen.getByRole('button', { name: 'קבוצה 2 מתוך 3 בוטים ומפתחות' }),
    ).toBeInTheDocument();
  });

  it('names a row with its heading and its count in words, and draws the figure for the eye only', () => {
    renderIndex({ rows });

    const first = screen.getByRole('link', { name: 'איך זה עובד (4 שאלות)' });
    const figure = within(first).getByText('4');
    expect(figure.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'פרטיות (שאלה אחת)' })).toBeInTheDocument();
  });

  it('draws the picture of each row, and not the number of a section', () => {
    renderIndex({ rows });

    const first = screen.getByRole('link', { name: /איך זה עובד/ });
    expect(first.querySelector('svg')).not.toBeNull();
    // A numbered section shows "1" before its words; a row with a picture does not.
    expect(within(first).queryByText('1')).not.toBeInTheDocument();
  });

  it('shows the number of a section, and no picture, when it has no rows', () => {
    renderIndex();

    const first = screen.getByRole('link', { name: /איך זה עובד/ });
    expect(within(first).getByText('1')).toBeInTheDocument();
    expect(first.querySelector('svg')).toBeNull();
  });

  it('marks the one being read with aria-current, in either kind of row', () => {
    renderIndex({ rows });

    expect(screen.getByRole('link', { name: /בוטים ומפתחות/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('link', { name: /איך זה עובד/ })).not.toHaveAttribute('aria-current');
  });

  it('puts the class of the page’s grid on the navigation, beside its own', () => {
    renderIndex({ className: 'min-[900px]:[grid-area:idx]' });

    const nav = screen.getByRole('navigation');
    expect(nav.className).toContain('min-[900px]:[grid-area:idx]');
    expect(nav.className).toContain('sticky');
  });

  it('tells the page which row was chosen, and keeps a click that opens elsewhere for the browser', async () => {
    const onChoose = vi.fn();
    renderIndex({ rows, onChoose });

    await userEvent.click(screen.getByRole('link', { name: /פרטיות/ }));
    expect(onChoose).toHaveBeenCalledWith(2);
  });
});
