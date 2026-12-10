import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { AmountsContext } from '../../contexts/amounts/AmountsContext.js';
import { AssetAmount } from './AssetAmount.js';
import { CardValue, NotYet } from './CardValue.js';
import { NumberCard } from './NumberCard.js';
import { NumberCards } from './NumberCards.js';
import { SignedAmount } from './SignedAmount.js';

/** The element that holds the text `text`, together with its parents up to the result's own span. */
const resultOf = (container: HTMLElement) => container.firstElementChild as HTMLElement;

describe('SignedAmount (rule 4 of docs/design.md: a number, its arrow, its sign and its word)', () => {
  it('a gain: the number and its arrow in `up`, with a plus and the word', () => {
    const { container } = render(<SignedAmount value="12.3" asset="USDT" />);

    expect(resultOf(container)).toHaveClass('text-up');
    expect(screen.getByText('+12.30 USDT')).toHaveClass('num');
    expect(screen.getByText('רווח')).toBeVisible();
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('a loss: `down`, a real minus sign (U+2212) and the word', () => {
    const { container } = render(<SignedAmount value="-3.2" asset="USDT" />);

    expect(resultOf(container)).toHaveClass('text-down');
    expect(screen.getByText('−3.20 USDT')).toBeVisible();
    expect(screen.getByText('הפסד')).toBeVisible();
    // A hyphen would break away from its figure at the end of a line.
    expect(container.textContent).not.toContain('-3.20');
  });

  it('zero is neither: no colour, no arrow, no sign, and words of its own', () => {
    const { container } = render(<SignedAmount value="0" asset="USDT" />);

    expect(container.querySelector('.text-up, .text-down')).toBeNull();
    expect(container.querySelector('svg')).toBeNull();
    expect(screen.getByText('0.00 USDT')).toBeVisible();
    expect(screen.getByText('ללא רווח או הפסד')).toBeVisible();
    expect(container.textContent).not.toMatch(/[+−]/);
  });

  it('a result smaller than the last digit is never shown as 0: the words say "of less than" and carry the sign', () => {
    const loss = render(<SignedAmount value="-0.004" asset="USDT" />);
    expect(resultOf(loss.container)).toHaveClass('text-down');
    expect(loss.container.textContent).toContain('הפסד של פחות מ־');
    expect(screen.getByText('0.01 USDT')).toBeVisible();
    expect(loss.container.textContent).not.toContain('0.00');
    loss.unmount();

    const gain = render(<SignedAmount value="0.004" asset="USDT" />);
    expect(resultOf(gain.container)).toHaveClass('text-up');
    expect(gain.container.textContent).toContain('רווח של פחות מ־');
  });

  it('keeps the words before the figure when the figure is a bound, so it reads in the right order', () => {
    const { container } = render(<SignedAmount value="-0.004" asset="USDT" />);

    const text = container.textContent ?? '';
    expect(text.indexOf('הפסד של פחות מ־')).toBeLessThan(text.indexOf('0.01'));
  });

  it('a coin that is not a dollar keeps its eight digits, with its own name', () => {
    render(<SignedAmount value="0.00012345" asset="BTC" />);

    expect(screen.getByText('+0.00012345 BTC')).toBeVisible();
  });

  it('shows words and no number for text that is not an amount', () => {
    const { container } = render(<SignedAmount value="not a number" asset="USDT" />);

    expect(container).toHaveTextContent('לא ניתן להציג את הסכום');
    expect(container.querySelector('.num')).toBeNull();
    expect(container.querySelector('.text-up, .text-down')).toBeNull();
  });

  it('never prints a percent', () => {
    const { container } = render(<SignedAmount value="12.3" asset="USDT" />);

    expect(container.textContent).not.toContain('%');
  });
});

describe('AssetAmount', () => {
  it('shows money to the cent with its coin, and groups the thousands', () => {
    render(<AssetAmount value="1234.5" asset="USDT" />);

    const number = screen.getByText('1,234.50 USDT');
    expect(number.tagName).toBe('BDI');
    expect(number).toHaveClass('num');
  });

  it('shows a quantity with its digits and without the zeros at the end', () => {
    render(<AssetAmount value="0.01500000" asset="BTC" quantity />);

    expect(screen.getByText('0.015 BTC')).toBeVisible();
  });

  it('says "less than" for a value smaller than the last digit, and never 0.00', () => {
    const { container } = render(<AssetAmount value="0.004" asset="USDT" />);

    expect(container.textContent).toBe('פחות מ־0.01 USDT');
  });

  it('shows a real zero as zero: a balance of nothing is a reading', () => {
    render(<AssetAmount value="0" asset="USDT" />);

    expect(screen.getByText('0.00 USDT')).toBeVisible();
  });

  it('never shows a negative amount as a positive one: a balance has no minus, so a minus is refused', () => {
    const { container } = render(<AssetAmount value="-5" asset="USDT" />);

    expect(container).toHaveTextContent('לא ניתן להציג את הסכום');
    expect(container.textContent).not.toContain('5.00');
  });

  it('refuses text that is not an amount of any kind', () => {
    const { container } = render(<AssetAmount value="1e3" asset="USDT" />);

    expect(container).toHaveTextContent('לא ניתן להציג את הסכום');
    expect(container.querySelector('.num')).toBeNull();
  });
});

describe('NumberCard and NumberCards (rule 25 of docs/design/data-pages.md)', () => {
  it('is a list of cards: a label, the value, and the notes that say how the number was made', () => {
    render(
      <NumberCards label="המספרים" columns={2}>
        <NumberCard label="יתרה" notes={['נקראה אתמול']}>
          <CardValue>
            <AssetAmount value="10" asset="USDT" />
          </CardValue>
        </NumberCard>
        <NumberCard label="עסקאות" notes={[]}>
          <NotYet />
        </NumberCard>
      </NumberCards>,
    );

    const list = screen.getByRole('list', { name: 'המספרים' });
    const cards = within(list).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).getByText('יתרה')).toBeVisible();
    expect(within(cards[0]!).getByText('10.00 USDT')).toBeVisible();
    expect(within(cards[0]!).getByText('נקראה אתמול')).toBeVisible();
  });

  it('a number that has not happened yet is "אין עדיין" and never 0', () => {
    const { container } = render(
      <NumberCard label="עסקאות" notes={['נספרות רק הוראות שהבורסה אישרה']}>
        <NotYet />
      </NumberCard>,
    );

    expect(screen.getByText('אין עדיין')).toBeVisible();
    expect(container.textContent).not.toMatch(/(^|\D)0(\D|$)/);
  });

  it('a card that needs a look has a dark edge and its notes say why, so the edge is not the only sign', () => {
    const { container } = render(
      <NumberCard label="יתרה" attention notes={['הקריאה האחרונה נכשלה']}>
        <NotYet />
      </NumberCard>,
    );

    expect(container.firstElementChild).toHaveClass('border-2', 'border-ink');
    expect(screen.getByText('הקריאה האחרונה נכשלה')).toBeVisible();
  });

  it('points at a note elsewhere on the page that qualifies the number', () => {
    const { container } = render(
      <NumberCard label="תוצאה" describedBy="unconfirmed-note" notes={[]}>
        <NotYet />
      </NumberCard>,
    );

    expect(container.firstElementChild).toHaveAttribute('aria-describedby', 'unconfirmed-note');
  });

  it('keeps the number of columns of the width it was given', () => {
    const three = render(
      <NumberCards label="שלוש" columns={3}>
        <NumberCard label="א" notes={[]}>
          <NotYet />
        </NumberCard>
      </NumberCards>,
    );
    expect(three.container.firstElementChild).toHaveClass('min-[720px]:grid-cols-3');
    three.unmount();

    const four = render(
      <NumberCards label="ארבע" columns={4}>
        <NumberCard label="א" notes={[]}>
          <NotYet />
        </NumberCard>
      </NumberCards>,
    );
    expect(four.container.firstElementChild).toHaveClass('min-[720px]:grid-cols-4');
  });
});

/** A page whose person asked the site to hide their amounts. */
const Hidden = ({ children }: { readonly children: ReactNode }) => (
  <AmountsContext.Provider value={{ hidden: true, notSaved: false, toggle: () => undefined }}>
    {children}
  </AmountsContext.Provider>
);

describe('when the person hid the amounts (the eye button of the bar)', () => {
  it('an amount is dots and its coin: the figure is not in the page at all, and a screen reader hears that it is hidden', () => {
    const { container } = render(
      <Hidden>
        <AssetAmount value="1234.56" asset="USDT" />
      </Hidden>,
    );

    expect(container.textContent).not.toMatch(/\d/);
    expect(container).toHaveTextContent('USDT');
    expect(screen.getByText('סכום מוסתר')).toHaveClass('sr-only');
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('•••••');
  });

  it('is the same dots for every value, so the size of an amount does not show', () => {
    const small = render(
      <Hidden>
        <AssetAmount value="0.5" asset="USDT" />
      </Hidden>,
    );
    const smallText = small.container.textContent;
    small.unmount();
    const large = render(
      <Hidden>
        <AssetAmount value="98765432.1" asset="USDT" />
      </Hidden>,
    );

    expect(large.container.textContent).toBe(smallText);
  });

  it('a quantity of a coin is hidden too, with its own coin', () => {
    const { container } = render(
      <Hidden>
        <AssetAmount value="0.12345678" asset="ETH" quantity />
      </Hidden>,
    );

    expect(container.textContent).not.toMatch(/\d/);
    expect(container).toHaveTextContent('ETH');
  });

  it('a result shows neither its figure nor its arrow, its sign or its word: nothing says whether it is a gain or a loss', () => {
    const loss = render(
      <Hidden>
        <SignedAmount value="-3.2" asset="USDT" />
      </Hidden>,
    );

    expect(loss.container.textContent).not.toMatch(/[\d+−]/);
    expect(loss.container.querySelector('.text-up, .text-down')).toBeNull();
    expect(loss.container.querySelector('svg')).toBeNull();
    expect(loss.container.textContent).not.toContain('הפסד');
    expect(loss.container).toHaveTextContent('USDT');
    expect(screen.getByText('סכום מוסתר')).toBeInTheDocument();
  });

  it('text that is not an amount is hidden the same way: nothing about the value reaches the page', () => {
    const { container } = render(
      <Hidden>
        <AssetAmount value="not a number" asset="USDT" />
      </Hidden>,
    );

    expect(container.textContent).not.toContain('לא ניתן להציג');
    expect(screen.getByText('סכום מוסתר')).toBeInTheDocument();
  });
});
