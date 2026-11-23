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

  describe('a value written left to right', () => {
    it('may break after the @ of an address and anywhere only as a last resort, never mid-word by default', () => {
      const { container } = render(
        <Facts>
          <Fact term="אימייל" ltr stacked>
            mast5779770@gmail.com
          </Fact>
        </Facts>,
      );

      const value = screen.getByText('אימייל', { selector: 'dt' })
        .nextElementSibling as HTMLElement;
      expect(value.querySelectorAll('wbr')).toHaveLength(1);
      expect(value.textContent).toBe('mast5779770@gmail.com');
      const text = container.querySelector('dd > span') as HTMLElement;
      expect(text).toHaveClass('[overflow-wrap:anywhere]');
      expect(text).not.toHaveClass('break-all');
      // Stacked, it sits under its term and not at the far edge of the card.
      expect(value).toHaveClass('self-start');
    });

    it('has no place to break in a value with no @, such as an id', () => {
      render(
        <Facts>
          <Fact term="מזהה" ltr>
            6ad0cd5bc7370b0c3254b45a
          </Fact>
        </Facts>,
      );

      const value = screen.getByText('מזהה', { selector: 'dt' }).nextElementSibling as HTMLElement;
      expect(value.querySelectorAll('wbr')).toHaveLength(0);
    });

    it('leaves a value that is not a plain text as it is', () => {
      render(
        <Facts>
          <Fact term="קישור" ltr>
            <a href="/x">a@b.com</a>
          </Fact>
        </Facts>,
      );

      const value = screen.getByText('קישור', { selector: 'dt' }).nextElementSibling as HTMLElement;
      expect(value.querySelectorAll('wbr')).toHaveLength(0);
      expect(screen.getByRole('link', { name: 'a@b.com' })).toBeInTheDocument();
    });
  });

  it('keeps a text that is not left to right as it is, with no break added', () => {
    render(
      <Facts>
        <Fact term="שם">נועה@כהן</Fact>
      </Facts>,
    );

    const value = screen.getByText('שם', { selector: 'dt' }).nextElementSibling as HTMLElement;
    expect(value.querySelectorAll('wbr')).toHaveLength(0);
  });
});
