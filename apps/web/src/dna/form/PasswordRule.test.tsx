import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PasswordRule } from './PasswordRule.js';

describe('PasswordRule', () => {
  it('shows an empty ring and the words while the rule is not met', () => {
    const { container } = render(<PasswordRule met={false}>לפחות 10 תווים</PasswordRule>);

    const rule = screen.getByText('לפחות 10 תווים').closest('p') as HTMLElement;
    expect(rule).toHaveAttribute('data-met', 'false');
    expect(rule.querySelector('svg')).toBeNull();
    expect(container.querySelector('span[aria-hidden="true"].rounded-full')).not.toBeNull();
    expect(rule).not.toHaveTextContent('מתקיים');
  });

  it('gains a green tick when it is met, and the words stay the same', () => {
    const { container, rerender } = render(<PasswordRule met={false}>לפחות 10 תווים</PasswordRule>);
    const before = screen.getByText('לפחות 10 תווים').textContent;

    rerender(<PasswordRule met>לפחות 10 תווים</PasswordRule>);

    const rule = screen.getByText('לפחות 10 תווים').closest('p') as HTMLElement;
    expect(screen.getByText('לפחות 10 תווים').textContent).toBe(before);
    expect(rule).toHaveAttribute('data-met', 'true');
    expect(rule.querySelector('svg')).toHaveClass('text-brand');
    expect(rule.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('span[aria-hidden="true"].rounded-full')).toBeNull();
  });

  it('says that it is met to a screen reader: colour and the tick are never the only sign', () => {
    render(<PasswordRule met>לפחות 10 תווים</PasswordRule>);

    expect(screen.getByText('- מתקיים')).toHaveClass('sr-only');
  });

  it('takes an id, so the field can be described by it', () => {
    render(
      <PasswordRule id="rule" met={false}>
        לפחות 10 תווים
      </PasswordRule>,
    );

    expect(document.getElementById('rule')).toHaveTextContent('לפחות 10 תווים');
  });
});
