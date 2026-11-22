import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Fact, Facts } from './Facts.js';

describe('Facts', () => {
  it('puts each value right after its term, in one list of terms and values', () => {
    const { container } = render(
      <Facts>
        <Fact term="אימייל" ltr>
          a@example.com
        </Fact>
        <Fact term="שם">נועה</Fact>
      </Facts>,
    );

    const term = screen.getByText('אימייל', { selector: 'dt' });
    expect(term.nextElementSibling?.textContent).toBe('a@example.com');
    expect(term.nextElementSibling).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('שם', { selector: 'dt' }).nextElementSibling).not.toHaveAttribute(
      'dir',
    );
    expect(container.querySelectorAll('dl')).toHaveLength(1);
  });
});
