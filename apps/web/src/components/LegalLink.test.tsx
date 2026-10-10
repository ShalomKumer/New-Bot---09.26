import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LegalLink } from './LegalLink.js';

describe('LegalLink', () => {
  it('opens the document in another tab, safely, and says so', () => {
    render(<LegalLink document="privacy">מדיניות הפרטיות</LegalLink>);

    const link = screen.getByRole('link', { name: 'מדיניות הפרטיות (נפתח בלשונית חדשה)' });
    expect(link).toHaveAttribute('href', '/legal/privacy');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });
});
