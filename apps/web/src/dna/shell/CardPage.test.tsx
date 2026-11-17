import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../../test/render.js';
import { CardPage } from './CardPage.js';

const renderPage = () =>
  renderApp(
    <CardPage title="אישור תנאי השימוש">
      <p>מה שיש בכרטיס</p>
    </CardPage>,
  );

describe('CardPage (docs/design/legal.md, round 3)', () => {
  it('is one clean, straight card, 448 px wide at most, with the page’s one heading in the display face', () => {
    renderPage();

    const heading = screen.getByRole('heading', { level: 1, name: 'אישור תנאי השימוש' });
    const card = heading.parentElement as HTMLElement;
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(card).toHaveClass(
      'rounded-card',
      'border',
      'bg-surface',
      'shadow-(--sh-card)',
      'max-w-md',
    );
    expect(heading).toHaveClass('font-display', 'text-title');
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(card).toContainElement(screen.getByText('מה שיש בכרטיס'));
  });

  it('has no character and no arriving spring: the room above the card is the page’s own', () => {
    const { container } = renderPage();

    expect(container.querySelector('[data-mood]')).toBeNull();
    expect(container.querySelector('.page-arrive')).toBeNull();
    expect(container.querySelector('svg[data-or]')).toBeNull();
  });

  it('is inside the shell: a skip link, the bar, the one main with the card, and the foot', () => {
    renderPage();

    expect(screen.getByRole('link', { name: 'דלג לתוכן' })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('heading', { level: 1, name: 'אישור תנאי השימוש' }),
    );
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it('puts its title in the tab', () => {
    renderPage();

    expect(globalThis.document.title).toContain('אישור תנאי השימוש');
  });
});
