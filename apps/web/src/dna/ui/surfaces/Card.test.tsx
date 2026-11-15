import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card } from './Card.js';

describe('Card (the clean card)', () => {
  it('holds what it is given and takes a class and the attributes of the element', () => {
    render(
      <Card className="w-full" aria-label="פרטים" data-testid="card">
        <p>תוכן</p>
      </Card>,
    );

    const card = screen.getByTestId('card');
    expect(card).toContainElement(screen.getByText('תוכן'));
    expect(card).toHaveClass('w-full');
    expect(card).toHaveAttribute('aria-label', 'פרטים');
  });

  it('is white, with a thin border, a soft shadow and a 14 px corner, and always straight', () => {
    render(<Card data-testid="card" />);

    const card = screen.getByTestId('card');
    expect(card).toHaveClass(
      'bg-surface',
      'border',
      'border-line',
      'rounded-card',
      'shadow-(--sh-card)',
      'p-(--sp-card)',
      'gap-(--sp-stack)',
    );
    expect(card.className).not.toMatch(/rotate|before:/);
  });

  it('can be a region of its own', () => {
    render(
      <Card as="section" aria-label="חשבון">
        x
      </Card>,
    );

    expect(screen.getByRole('region', { name: 'חשבון' }).tagName).toBe('SECTION');
  });
});
