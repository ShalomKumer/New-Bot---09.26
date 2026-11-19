import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useId, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { TabPanel } from './TabPanel.js';
import { nextTabIndex, readsRightToLeft } from './tabKeys.js';
import { Tabs, type TabItem } from './Tabs.js';

const TABS: readonly TabItem[] = [
  { id: 'details', label: 'פרטים וסיסמה' },
  { id: 'security', label: 'אבטחה' },
  { id: 'data', label: 'מידע ומחיקה' },
];

/** A strip with its three panels, each holding a button so that "what is open in a panel" can be checked. */
const Harness = ({ first = 'details' }: { readonly first?: string }) => {
  const idBase = useId();
  const [selected, setSelected] = useState(first);
  return (
    <>
      <Tabs
        tabs={TABS}
        selected={selected}
        onSelect={setSelected}
        label="חלקי החשבון"
        idBase={idBase}
      />
      {TABS.map((tab) => (
        <TabPanel key={tab.id} id={tab.id} selected={tab.id === selected} idBase={idBase}>
          <button type="button">{`פעולה ב-${tab.label}`}</button>
        </TabPanel>
      ))}
    </>
  );
};

const tab = (name: string) => screen.getByRole('tab', { name });

afterEach(() => {
  document.documentElement.removeAttribute('dir');
});

describe('nextTabIndex', () => {
  it('goes forward with the arrow that points the way a right-to-left page reads, and wraps', () => {
    expect(nextTabIndex('ArrowLeft', 0, 3, true)).toBe(1);
    expect(nextTabIndex('ArrowLeft', 2, 3, true)).toBe(0);
    expect(nextTabIndex('ArrowRight', 0, 3, true)).toBe(2);
    expect(nextTabIndex('ArrowRight', 2, 3, true)).toBe(1);
  });

  it('turns the arrows round in a left-to-right page', () => {
    expect(nextTabIndex('ArrowRight', 0, 3, false)).toBe(1);
    expect(nextTabIndex('ArrowLeft', 0, 3, false)).toBe(2);
  });

  it('goes to the ends with Home and End, and leaves every other key alone', () => {
    expect(nextTabIndex('Home', 2, 3, true)).toBe(0);
    expect(nextTabIndex('End', 0, 3, true)).toBe(2);
    expect(nextTabIndex('ArrowDown', 0, 3, true)).toBeUndefined();
    expect(nextTabIndex('a', 0, 3, true)).toBeUndefined();
    expect(nextTabIndex('Home', 0, 0, true)).toBeUndefined();
  });
});

describe('readsRightToLeft', () => {
  it('is right to left unless the nearest dir says ltr', () => {
    const element = document.createElement('div');
    document.body.append(element);

    expect(readsRightToLeft(element)).toBe(true);
    document.documentElement.dir = 'rtl';
    expect(readsRightToLeft(element)).toBe(true);
    document.documentElement.dir = 'ltr';
    expect(readsRightToLeft(element)).toBe(false);
    element.setAttribute('dir', 'rtl');
    expect(readsRightToLeft(element)).toBe(true);
    element.remove();
  });
});

describe('Tabs (the DNA)', () => {
  it('is a tablist with a name, and a tab for each of the three', () => {
    render(<Harness />);

    expect(screen.getByRole('tablist', { name: 'חלקי החשבון' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((element) => element.textContent)).toEqual([
      'פרטים וסיסמה',
      'אבטחה',
      'מידע ומחיקה',
    ]);
  });

  it('marks the chosen tab, puts only it in the tab order, and lets only it name its panel', () => {
    render(<Harness />);

    expect(tab('פרטים וסיסמה')).toHaveAttribute('aria-selected', 'true');
    expect(tab('פרטים וסיסמה')).toHaveAttribute('tabindex', '0');
    expect(tab('אבטחה')).toHaveAttribute('aria-selected', 'false');
    expect(tab('אבטחה')).toHaveAttribute('tabindex', '-1');

    const panel = screen.getByRole('tabpanel', { name: 'פרטים וסיסמה' });
    expect(tab('פרטים וסיסמה').getAttribute('aria-controls')).toBe(panel.id);
    expect(tab('אבטחה')).not.toHaveAttribute('aria-controls');
    expect(tab('מידע ומחיקה')).not.toHaveAttribute('aria-controls');
  });

  it('keeps every panel in the page and hides the ones that are not chosen', () => {
    render(<Harness />);

    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getAllByRole('tabpanel', { hidden: true })).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'פעולה ב-פרטים וסיסמה' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'פעולה ב-אבטחה', hidden: true })).not.toBeVisible();
  });

  it('chooses a tab by a click', async () => {
    render(<Harness />);

    await userEvent.click(tab('מידע ומחיקה'));

    expect(tab('מידע ומחיקה')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'מידע ומחיקה' })).toBeVisible();
  });

  it('chooses and focuses together by the arrows, left being the next one, and wraps round', async () => {
    render(<Harness />);
    tab('פרטים וסיסמה').focus();

    await userEvent.keyboard('{ArrowLeft}');
    expect(tab('אבטחה')).toHaveFocus();
    expect(tab('אבטחה')).toHaveAttribute('aria-selected', 'true');

    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(tab('פרטים וסיסמה')).toHaveFocus();

    await userEvent.keyboard('{ArrowRight}');
    expect(tab('מידע ומחיקה')).toHaveFocus();
    expect(tab('מידע ומחיקה')).toHaveAttribute('aria-selected', 'true');
  });

  it('goes to the first and the last with Home and End', async () => {
    render(<Harness first="security" />);
    tab('אבטחה').focus();

    await userEvent.keyboard('{End}');
    expect(tab('מידע ומחיקה')).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(tab('פרטים וסיסמה')).toHaveFocus();
    expect(tab('פרטים וסיסמה')).toHaveAttribute('aria-selected', 'true');
  });

  it('turns the arrows round in a left-to-right page', async () => {
    document.documentElement.dir = 'ltr';
    render(<Harness />);
    tab('פרטים וסיסמה').focus();

    await userEvent.keyboard('{ArrowRight}');

    expect(tab('אבטחה')).toHaveFocus();
  });

  it('leaves a key that is not its own to the page, and Tab leaves the strip for the panel', async () => {
    render(<Harness />);
    tab('פרטים וסיסמה').focus();

    await userEvent.keyboard('{ArrowDown}');
    expect(tab('פרטים וסיסמה')).toHaveFocus();

    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'פעולה ב-פרטים וסיסמה' })).toHaveFocus();
  });
});
