import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { Footer } from './Footer.js';

describe('Footer', () => {
  it('links to the three legal documents, for everyone', () => {
    render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: 'מסמכים משפטיים' });
    expect(within(nav).getByRole('link', { name: 'תנאי שימוש' })).toHaveAttribute(
      'href',
      '/legal/terms',
    );
    expect(within(nav).getByRole('link', { name: 'מדיניות פרטיות' })).toHaveAttribute(
      'href',
      '/legal/privacy',
    );
    expect(within(nav).getByRole('link', { name: 'גילוי סיכונים' })).toHaveAttribute(
      'href',
      '/legal/risk',
    );
    expect(screen.getByText(/מסחר אוטומטי/)).toBeInTheDocument();
  });

  it('links to the help page and to writing to the operator, for everyone', () => {
    render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: 'עזרה' });
    expect(within(nav).getByRole('link', { name: 'עזרה' })).toHaveAttribute('href', '/help');
    expect(within(nav).getByRole('link', { name: 'יצירת קשר' })).toHaveAttribute(
      'href',
      '/contact',
    );
  });
});
