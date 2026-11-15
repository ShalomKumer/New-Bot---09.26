import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Address } from './Address.js';

describe('Address', () => {
  it('shows the address bold, left to right and isolated from the Hebrew around it', () => {
    render(
      <p>
        שלחנו אל <Address>dana@example.com</Address>, בדקו.
      </p>,
    );

    const address = screen.getByText('dana@example.com');
    expect(address.tagName).toBe('BDI');
    expect(address).toHaveAttribute('dir', 'ltr');
    expect(address).toHaveClass('font-semibold');
  });

  it('is on the butter highlight with the fixed dark ink, which the theme does not change', () => {
    render(<Address>dana@example.com</Address>);

    expect(screen.getByText('dana@example.com')).toHaveClass('bg-butter', 'text-fixed-ink');
  });

  it('stays part of the sentence it is in: the sentence reads whole', () => {
    render(
      <p>
        אם יש חשבון עם הכתובת <Address>dana@example.com</Address>, שלחנו אליה קישור.
      </p>,
    );

    expect(screen.getByText(/אם יש חשבון עם הכתובת/)).toHaveTextContent(
      'אם יש חשבון עם הכתובת dana@example.com, שלחנו אליה קישור.',
    );
  });
});
