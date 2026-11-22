import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Moment } from './Moment.js';

describe('Moment', () => {
  it('is a time element that carries the machine-readable moment, in a piece of its own', () => {
    const { container } = render(<Moment iso="2026-10-31T09:30:00.000Z" />);

    const time = container.querySelector('time');
    expect(time).toHaveAttribute('datetime', '2026-10-31T09:30:00.000Z');
    expect(time?.querySelector('bdi')).not.toBeNull();
  });
});
