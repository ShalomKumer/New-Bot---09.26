import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LegalLink } from './LegalLink.js';

describe('LegalLink', () => {
  it('opens the document in another tab, safely', () => {
    render(<LegalLink document="privacy">מדיניות הפרטיות</LegalLink>);

    const link = screen.getByRole('link', { name: 'מדיניות הפרטיות' });
    expect(link).toHaveAttribute('href', '/legal/privacy');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('says it opens in another tab as its description, and keeps that out of its name', () => {
    render(<LegalLink document="terms">תנאי השימוש</LegalLink>);

    const link = screen.getByRole('link', { name: 'תנאי השימוש' });
    expect(link).toHaveAccessibleDescription('נפתח בלשונית חדשה');
  });

  it('gives each link its own description, so several in one page do not share one', () => {
    render(
      <>
        <LegalLink document="terms">תנאי השימוש</LegalLink>
        <LegalLink document="risk">גילוי הסיכונים</LegalLink>
      </>,
    );

    const ids = screen.getAllByRole('link').map((link) => link.getAttribute('aria-describedby'));
    expect(new Set(ids).size).toBe(2);
  });
});
