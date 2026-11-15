import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CircleCheckIcon, MailIcon } from '../../icons/icons.js';
import { Alert } from './Alert.js';

describe('Alert (the DNA)', () => {
  it('interrupts for an error and is announced politely for good news and information', () => {
    const { rerender } = render(<Alert tone="error">נכשל</Alert>);
    expect(screen.getByRole('alert')).toHaveTextContent('נכשל');

    rerender(<Alert tone="success">נשמר</Alert>);
    expect(screen.getByRole('status')).toHaveTextContent('נשמר');

    rerender(<Alert tone="info">עדכון</Alert>);
    expect(screen.getByRole('status')).toHaveTextContent('עדכון');
  });

  it('has no role of its own when it sits in a live region the page already has', () => {
    render(
      <Alert tone="error" silent>
        נכשל
      </Alert>,
    );

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('נכשל')).toBeVisible();
  });

  it('has an icon beside the words, hidden from assistive technology, so colour is never the only sign', () => {
    const { container } = render(<Alert tone="error">נכשל</Alert>);

    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it.each([
    ['error', 'border-down', 'text-down'],
    ['success', 'border-brand', 'text-brand'],
    ['info', 'border-line-strong', 'text-muted'],
  ] as const)(
    '%s: the tone is the edge and the icon, the words stay in ink on the card',
    (tone, edge, tint) => {
      const { container } = render(<Alert tone={tone}>x</Alert>);

      const box = container.firstElementChild;
      expect(box).toHaveClass(edge, 'border-[1.5px]', 'bg-surface', 'text-ink', 'rounded-alert');
      expect(container.querySelector('svg')).toHaveClass(tint);
      // A tint of the tone under the words would put them under 4.5:1 in light (docs/design.md): the fill is the card's.
      expect(box?.className).not.toMatch(/bg-(down|brand|up)\//);
    },
  );

  it('comes in without the spring’s overshoot', () => {
    const { container } = render(<Alert tone="error">x</Alert>);

    expect(container.firstElementChild).toHaveClass('error-in');
  });

  it('takes an icon of its own for an answer the site cannot confirm, and keeps the tone’s edge and colour', () => {
    const { container } = render(
      <Alert tone="info" icon={MailIcon}>
        אם יש חשבון, שלחנו קישור
      </Alert>,
    );

    const box = container.firstElementChild;
    expect(box).toHaveClass('border-line-strong');
    const icon = container.querySelector('svg');
    expect(icon).toHaveClass('text-muted');
    expect(icon?.innerHTML).toBe(render(<MailIcon />).container.querySelector('svg')?.innerHTML);
    expect(icon).toHaveAttribute('aria-hidden', 'true');
  });

  it('draws the tone’s own icon when it is not given one', () => {
    const { container } = render(<Alert tone="success">x</Alert>);

    expect(container.querySelector('svg')?.innerHTML).toBe(
      render(<CircleCheckIcon />).container.querySelector('svg')?.innerHTML,
    );
  });
});
