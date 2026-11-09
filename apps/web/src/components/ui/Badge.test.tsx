import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge } from './Badge.js';

describe('Badge', () => {
  it('says its words, in a neutral tone unless told another', () => {
    render(<Badge>מנהל</Badge>);
    expect(screen.getByText('מנהל')).toHaveClass('bg-surface-secondary');
  });

  it.each([
    ['good', 'bg-up/10'],
    ['attention', 'bg-accent/10'],
    ['bad', 'bg-down/10'],
  ] as const)('has the %s tone', (tone, className) => {
    render(<Badge tone={tone}>פעיל</Badge>);
    expect(screen.getByText('פעיל')).toHaveClass(className);
  });

  it('never carries a raw colour of the framework - tokens only', () => {
    render(<Badge tone="bad">נכשל</Badge>);
    expect(screen.getByText('נכשל').className).not.toMatch(/\b(red|green|blue|neutral|gray)-\d/);
  });
});
