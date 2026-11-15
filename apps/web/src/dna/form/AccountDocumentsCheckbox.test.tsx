import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { AccountDocumentsCheckbox } from './AccountDocumentsCheckbox.js';

describe('AccountDocumentsCheckbox (the DNA)', () => {
  it('is one box for the terms and the privacy policy, and the minimum age, with a link to each', () => {
    render(<AccountDocumentsCheckbox documents={['terms', 'privacy']} />);

    const box = screen.getByRole('checkbox');
    expect(box).toHaveAccessibleName(
      // (The test environment's computation of a name puts a space before the comma, after the link's hidden hint; a browser does not.)
      /קראתי ואני מסכים\/ה לתנאי השימוש וכן למדיניות הפרטיות\s*, ואני בן\/בת 18 או יותר\./,
    );
    expect(screen.getByRole('link', { name: 'תנאי השימוש' })).toHaveAttribute(
      'href',
      '/legal/terms',
    );
    expect(screen.getByRole('link', { name: 'מדיניות הפרטיות' })).toHaveAttribute(
      'href',
      '/legal/privacy',
    );
  });

  it('names only the documents it is given: later it agrees only to the ones that changed', () => {
    render(<AccountDocumentsCheckbox documents={['privacy']} />);

    expect(screen.queryByRole('link', { name: 'תנאי השימוש' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'מדיניות הפרטיות' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).not.toHaveAccessibleName(/וכן/);
  });

  it('opens each link in another tab, safely, and says so to a screen reader as a description, not in the name', () => {
    render(<AccountDocumentsCheckbox documents={['terms']} />);

    const link = screen.getByRole('link', { name: 'תנאי השימוש' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAccessibleDescription('נפתח בלשונית חדשה');
    expect(link).not.toHaveAccessibleName(/לשונית/);
  });

  it('tells a link from its sentence by colour and an underline, and gives it a 44 px target', () => {
    render(<AccountDocumentsCheckbox documents={['terms']} />);

    const link = screen.getByRole('link', { name: 'תנאי השימוש' });
    expect(link).toHaveClass('text-link', 'underline', 'after:-inset-y-3.5');
  });

  it('is ticked by the person, and says what is missing under the sentence', async () => {
    render(<AccountDocumentsCheckbox documents={['terms']} error="יש לאשר כדי להמשיך" />);
    const box = screen.getByRole('checkbox');

    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAccessibleDescription(/יש לאשר כדי להמשיך/);
    await userEvent.click(box);
    expect(box).toBeChecked();
  });
});
