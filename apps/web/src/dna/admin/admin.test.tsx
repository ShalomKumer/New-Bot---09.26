import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Fact, Facts } from '../ui/Facts.js';
import { Moment } from '../ui/Moment.js';
import { PickRow, rowClassName } from './PickRow.js';
import { PlainText } from './PlainText.js';
import { RowsCard } from './RowsCard.js';
import { SidePanel, SplitView } from './SplitView.js';

describe('RowsCard', () => {
  it('is a named list, so a screen reader says what it is and how many rows it has', () => {
    render(
      <RowsCard label="המשתמשים">
        <li>one</li>
        <li>two</li>
      </RowsCard>,
    );

    const list = screen.getByRole('list', { name: 'המשתמשים' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  });
});

describe('PickRow', () => {
  const rows = (onPick = vi.fn()) =>
    render(
      <RowsCard label="rows">
        <PickRow id="a" selected controls="panel" onPick={() => onPick('a')}>
          <span>first</span>
        </PickRow>
        <PickRow id="b" selected={false} controls="panel" onPick={() => onPick('b')}>
          <span>second</span>
        </PickRow>
      </RowsCard>,
    );

  it('says which row is chosen with aria-current, and every row says which panel it controls', () => {
    rows();

    const [first, second] = screen.getAllByRole('button');
    expect(first).toHaveAttribute('aria-current', 'true');
    expect(second).not.toHaveAttribute('aria-current');
    expect(first).toHaveAttribute('aria-controls', 'panel');
    expect(second).toHaveAttribute('aria-controls', 'panel');
  });

  it('chooses a row on a click or on Enter, and is never `disabled`', async () => {
    const onPick = vi.fn();
    rows(onPick);

    const second = screen.getByRole('button', { name: 'second' });
    await userEvent.click(second);
    second.focus();
    await userEvent.keyboard('{Enter}');

    expect(onPick).toHaveBeenCalledTimes(2);
    expect(onPick).toHaveBeenCalledWith('b');
    expect(second).not.toHaveAttribute('disabled');
  });

  it('marks the chosen row with an edge and a fill, never with the fill alone', () => {
    expect(rowClassName(true)).toContain('border-s-brand');
    expect(rowClassName(true)).toContain('bg-surface-2');
    expect(rowClassName(false)).toContain('border-s-transparent');
    expect(rowClassName(false)).not.toContain('border-s-brand');
    // A row is at least 64 px high: one target for a finger.
    expect(rowClassName(false)).toContain('min-h-16');
  });

  it('keeps the edge for the chosen row alone in forced colours, where a transparent border is drawn like any other', () => {
    expect(rowClassName(false)).toContain('forced-colors:border-s-0');
    expect(rowClassName(false)).toContain('forced-colors:ps-6');
    expect(rowClassName(true)).not.toContain('forced-colors');
  });
});

describe('SplitView', () => {
  const view = (wide: boolean) =>
    render(
      <SplitView
        wide={wide}
        list={<p>the list</p>}
        panel={
          <SidePanel id="panel" labelledBy="panel-h">
            <h2 id="panel-h">the panel</h2>
          </SidePanel>
        }
      />,
    );

  it('puts the panel beside the list on a wide screen', () => {
    view(true);

    expect(screen.getByText('the list')).toBeVisible();
    expect(screen.getByRole('complementary', { name: 'the panel' })).toBeVisible();
  });

  it('puts the list first and narrow, and the reader after it and wide, for a conversation', () => {
    const { container } = render(
      <SplitView
        wide
        layout="reader"
        list={<p>the list</p>}
        panel={
          <SidePanel id="panel" labelledBy="panel-h" sticky={false}>
            <h2 id="panel-h">the reader</h2>
          </SidePanel>
        }
      />,
    );

    expect(container.firstElementChild).toHaveClass('grid-cols-[380px_minmax(0,1fr)]');
    expect(container.firstElementChild).not.toHaveClass('grid-cols-[minmax(0,1fr)_380px]');
    expect(screen.getByRole('complementary', { name: 'the reader' })).not.toHaveClass('sticky');
  });

  it('draws no panel at all on a phone, so nothing in it can be reached or announced twice', () => {
    view(false);

    expect(screen.getByText('the list')).toBeVisible();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(screen.queryByText('the panel')).not.toBeInTheDocument();
  });

  // The classes ARE the contract here (jsdom has no layout): the walk of the branch measured the sticky panel under the 73 px bar at 1024 px.
  it('keeps the panel in view under the bar, unless it is a panel that can be taller than the screen', () => {
    const { rerender } = render(
      <SidePanel id="p" labelledBy="h">
        <h2 id="h">x</h2>
      </SidePanel>,
    );
    expect(screen.getByRole('complementary')).toHaveClass('sticky', 'top-24');

    rerender(
      <SidePanel id="p" labelledBy="h" sticky={false}>
        <h2 id="h">x</h2>
      </SidePanel>,
    );
    expect(screen.getByRole('complementary')).not.toHaveClass('sticky');
  });

  it('is a stop of the Tab key of its own only when it scrolls, so its text can be read with the arrows', () => {
    const { rerender } = render(
      <SidePanel id="p" labelledBy="h">
        <h2 id="h">x</h2>
      </SidePanel>,
    );
    expect(screen.getByRole('complementary')).not.toHaveAttribute('tabindex');

    rerender(
      <SidePanel id="p" labelledBy="h" scrolls>
        <h2 id="h">x</h2>
      </SidePanel>,
    );
    expect(screen.getByRole('complementary')).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('complementary')).toHaveClass('overflow-y-auto');
  });
});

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

describe('Moment', () => {
  it('is a time element that carries the machine-readable moment, in a piece of its own', () => {
    const { container } = render(<Moment iso="2026-10-31T09:30:00.000Z" />);

    const time = container.querySelector('time');
    expect(time).toHaveAttribute('datetime', '2026-10-31T09:30:00.000Z');
    expect(time?.querySelector('bdi')).not.toBeNull();
  });
});

describe('PlainText', () => {
  it('gives each line a direction of its own and never turns anything into a link', () => {
    const { container } = render(
      <PlainText text={'שלום\r\nmy address is a@example.com\n\nתודה'} />,
    );

    const lines = [...container.querySelectorAll('span')];
    expect(lines.map((line) => line.textContent)).toEqual([
      'שלום',
      'my address is a@example.com',
      '',
      'תודה',
    ]);
    expect(lines.every((line) => line.getAttribute('dir') === 'auto')).toBe(true);
    expect(container.querySelector('a')).toBeNull();
  });

  it('shows markup as the characters it is', () => {
    const { container } = render(<PlainText text={'<b>bold</b><img src=x onerror=alert(1)>'} />);

    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('<b>bold</b><img src=x onerror=alert(1)>');
  });
});
