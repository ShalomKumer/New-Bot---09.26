import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crossing, FakeObserver } from '../../test/fakeObserver.js';
import { KeyIcon, UserIcon } from '../icons/icons.js';
import { SettingsCard } from '../ui/surfaces/SettingsCard.js';
import { IndexedSections, type IndexedSection } from './IndexedSections.js';

const TWO: readonly IndexedSection[] = [
  {
    key: 'profile',
    title: 'פרטים',
    content: (
      <SettingsCard title="פרטים" icon={<UserIcon />}>
        <p>השם והכתובת</p>
      </SettingsCard>
    ),
  },
  {
    key: 'password',
    title: 'סיסמה',
    content: (
      <SettingsCard title="סיסמה" icon={<KeyIcon />}>
        <p>שינוי סיסמה</p>
      </SettingsCard>
    ),
  },
];

const renderSections = (sections = TWO, selected = true, idPrefix = 'details') =>
  render(
    <IndexedSections
      idPrefix={idPrefix}
      label="חלקי החשבון"
      unit="קטע"
      selected={selected}
      sections={sections}
    />,
  );

afterEach(() => {
  vi.unstubAllGlobals();
  FakeObserver.all = [];
});

describe('IndexedSections (the DNA)', () => {
  it('draws a card for each section with its heading inside, and the index beside them', () => {
    renderSections();

    const nav = screen.getByRole('navigation', { name: 'חלקי החשבון' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['1 פרטים', '2 סיסמה']);
    expect(screen.getByRole('heading', { level: 2, name: 'פרטים' })).toBeInTheDocument();
    expect(screen.getByText('השם והכתובת')).toBeInTheDocument();
  });

  it('gives its cards and headings ids that start with its own prefix, and links the index to them', () => {
    renderSections(TWO, true, 'security');

    expect(document.getElementById('security-1')).toContainElement(
      screen.getByRole('region', { name: 'פרטים' }),
    );
    expect(document.getElementById('security-2')).toHaveTextContent('סיסמה');
    expect(screen.getByRole('link', { name: '2 סיסמה' })).toHaveAttribute('href', '#security-2');
    expect(document.getElementById('section-1')).toBeNull();
  });

  it('draws no index for a single card: it would be a link that leads nowhere', () => {
    renderSections(TWO.slice(0, 1));

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'פרטים' })).toBeInTheDocument();
  });

  it('moves focus to the heading of the card that is chosen in the index', async () => {
    renderSections();

    await userEvent.click(screen.getByRole('link', { name: '2 סיסמה' }));

    expect(screen.getByRole('heading', { name: 'סיסמה' })).toHaveFocus();
    expect(screen.getByRole('link', { name: '2 סיסמה' })).toHaveAttribute('aria-current', 'true');
  });

  it('follows the reader: the card that crosses the middle of the screen is the one marked', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    renderSections(TWO, true, 'data');

    expect(screen.getByRole('link', { name: '1 פרטים' })).toHaveAttribute('aria-current', 'true');
    crossing('data-2', true);

    expect(screen.getByRole('link', { name: '2 סיסמה' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: '1 פרטים' })).not.toHaveAttribute('aria-current');
  });

  it('starts again from the first card each time its tab is chosen, and keeps the place of a tab that is not on show', async () => {
    const view = renderSections();
    await userEvent.click(screen.getByRole('link', { name: '2 סיסמה' }));
    expect(screen.getByRole('link', { name: '2 סיסמה' })).toHaveAttribute('aria-current', 'true');

    view.rerender(
      <IndexedSections
        idPrefix="details"
        label="חלקי החשבון"
        unit="קטע"
        selected={false}
        sections={TWO}
      />,
    );
    expect(screen.getByRole('link', { name: '2 סיסמה', hidden: true })).toHaveAttribute(
      'aria-current',
      'true',
    );

    view.rerender(
      <IndexedSections idPrefix="details" label="חלקי החשבון" unit="קטע" selected sections={TWO} />,
    );
    expect(screen.getByRole('link', { name: '1 פרטים' })).toHaveAttribute('aria-current', 'true');
  });

  it('is the page the stylesheet of the documents finds by data-document', () => {
    const { container } = renderSections();

    expect(container.querySelector('[data-document]')).not.toBeNull();
  });
});
