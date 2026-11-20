import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PairChips } from './PairChips.js';
import { StrategyTile } from './StrategyTile.js';

describe('PairChips', () => {
  it('is a list named for what it holds, with the pair, the time frame and a chip for each exchange', () => {
    render(
      <PairChips
        symbol="ETHUSDT"
        timeframe="4h"
        exchanges={['binance', 'bybit']}
        label="פרטי האסטרטגיה"
      />,
    );

    const list = screen.getByRole('list', { name: 'פרטי האסטרטגיה' });
    const items = within(list)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(items).toEqual(['ETHUSDT', '4h', 'Binance', 'Bybit']);
  });

  it('sets the pair and the time frame left to right inside the Hebrew line, and hides the icons from a screen reader', () => {
    const { container } = render(
      <PairChips symbol="BTCUSDT" timeframe="1D" exchanges={['binance']} label="פרטים" />,
    );

    expect(container.querySelectorAll('bdi.num')).toHaveLength(2);
    expect(container.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(3);
  });
});

describe('StrategyTile', () => {
  it('is a picture of nothing: hidden from a screen reader', () => {
    const { container } = render(<StrategyTile />);

    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });
});
