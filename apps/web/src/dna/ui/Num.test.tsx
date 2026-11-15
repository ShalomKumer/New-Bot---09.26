import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Num } from './Num.js';

describe('Num (rule 17 of docs/design.md)', () => {
  it('is an isolated bdi with the num class, so it reads left to right inside Hebrew text', () => {
    render(
      <p>
        יתרה: <Num>1,234.50</Num> USDT
      </p>,
    );

    const number = screen.getByText('1,234.50');
    expect(number.tagName).toBe('BDI');
    expect(number).toHaveClass('num');
  });
});
