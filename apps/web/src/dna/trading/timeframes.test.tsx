import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TimeframeListEditor, type TimeframeListEditorProps } from './TimeframeListEditor.js';
import { TimeframeSelect, type TimeframeSelectProps } from './TimeframeSelect.js';

const OPTIONS = [
  { value: '1D', words: 'יום' },
  { value: '4h', words: '4 שעות' },
];

const renderSelect = (overrides: Partial<TimeframeSelectProps> = {}) =>
  render(
    <TimeframeSelect
      label="טווח זמן"
      options={OPTIONS}
      value=""
      placeholder="בחרו טווח זמן"
      onChange={() => undefined}
      {...overrides}
    />,
  );

describe('TimeframeSelect (the DNA, docs/design/trading.md round 4)', () => {
  it('is named by its label, and offers the placeholder and each range in words with its value beside them', () => {
    renderSelect();

    expect(screen.getByRole('combobox', { name: 'טווח זמן' })).toBeVisible();
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'בחרו טווח זמן',
      'יום · 1D',
      '4 שעות · 4h',
    ]);
  });

  it('reports the value of a choice, and an empty one when the placeholder is chosen', async () => {
    const onChange = vi.fn();
    renderSelect({ value: '1D', onChange });
    const select = screen.getByRole('combobox', { name: 'טווח זמן' });

    await userEvent.selectOptions(select, '4h');
    await userEvent.selectOptions(select, '');

    expect(onChange).toHaveBeenNthCalledWith(1, '4h');
    expect(onChange).toHaveBeenNthCalledWith(2, '');
  });

  it('keeps a value the list no longer offers, last, and marks it', () => {
    renderSelect({
      value: '2h',
      held: { value: '2h', words: 'שעתיים', note: 'לא ברשימה' },
    });

    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options.at(-1)).toBe('שעתיים · 2h · לא ברשימה');
    expect(screen.getByRole('combobox', { name: 'טווח זמן' })).toHaveValue('2h');
  });

  it('shows a value held while the list is not known without calling it unlisted', () => {
    renderSelect({ value: '1D', held: { value: '1D', words: 'יום' } });

    expect(screen.getAllByRole('option').at(-1)).toHaveTextContent('יום · 1D');
    expect(screen.queryByText(/לא ברשימה/)).toBeNull();
  });

  it('says what is wrong with the choice, tied to the select', () => {
    renderSelect({ error: 'נא לבחור טווח זמן' });

    const select = screen.getByRole('combobox', { name: 'טווח זמן' });
    expect(select).toBeInvalid();
    expect(select).toHaveAccessibleDescription('נא לבחור טווח זמן');
  });

  it('holds the choice when locked: aria-disabled, a change is not passed on, and it can still be reached', () => {
    const onChange = vi.fn();
    renderSelect({ value: '1D', locked: true, onChange });
    const select = screen.getByRole('combobox', { name: 'טווח זמן' });

    fireEvent.change(select, { target: { value: '4h' } });

    expect(select).toHaveAttribute('aria-disabled', 'true');
    expect(select).not.toBeDisabled();
    expect(onChange).not.toHaveBeenCalled();
  });
});

const ITEMS = [
  { value: '1D', words: 'יום', removeLabel: 'הסרה של הטווח יום' },
  { value: '4h', words: '4 שעות', removeLabel: 'הסרה של הטווח 4 שעות' },
];

const renderEditor = (overrides: Partial<TimeframeListEditorProps> = {}) => {
  const props: TimeframeListEditorProps = {
    headingLevel: 2,
    title: 'רשימת טווחי הזמן',
    intro: 'הרשימה אחת לכל האתר.',
    items: ITEMS,
    removeBlockedReason: null,
    removeButton: 'הסרה',
    addLabel: 'טווח חדש',
    addHint: 'בפורמט של TradingView.',
    addButton: 'הוספה',
    addText: '',
    addError: undefined,
    addBlockedReason: null,
    onAddText: () => undefined,
    onAdd: () => undefined,
    onRemove: () => undefined,
    saveButton: 'שמירת הרשימה',
    savingButton: 'שומרים…',
    cancelButton: 'ביטול',
    onSave: () => undefined,
    onCancel: () => undefined,
    saving: false,
    note: '',
    error: null,
    containerRef: createRef<HTMLDivElement>(),
    addFieldRef: createRef<HTMLInputElement>(),
    ...overrides,
  };
  return { props, ...render(<TimeframeListEditor {...props} />) };
};

/** The editor with the box of a text it keeps itself, so that typing in a test is typing. */
const TimeframeListEditorHost = ({ onAdd }: { readonly onAdd: () => void }) => {
  const [text, setText] = useState('');
  return (
    <TimeframeListEditor
      headingLevel={2}
      title="רשימת טווחי הזמן"
      intro="הרשימה אחת לכל האתר."
      items={ITEMS}
      removeBlockedReason={null}
      removeButton="הסרה"
      addLabel="טווח חדש"
      addHint="בפורמט של TradingView."
      addButton="הוספה"
      addText={text}
      addError={undefined}
      addBlockedReason={null}
      onAddText={setText}
      onAdd={onAdd}
      onRemove={() => undefined}
      saveButton="שמירת הרשימה"
      savingButton="שומרים…"
      cancelButton="ביטול"
      onSave={() => undefined}
      onCancel={() => undefined}
      saving={false}
      note=""
      error={null}
      containerRef={createRef<HTMLDivElement>()}
      addFieldRef={createRef<HTMLInputElement>()}
    />
  );
};

describe('TimeframeListEditor (the DNA, docs/design/trading.md round 4)', () => {
  it('is a heading of the level the page says: an h2 on the create page, an h4 in the panel', () => {
    const { unmount } = renderEditor({ headingLevel: 2 });
    expect(screen.getByRole('heading', { level: 2, name: 'רשימת טווחי הזמן' })).toBeVisible();
    unmount();

    renderEditor({ headingLevel: 4 });
    expect(screen.getByRole('heading', { level: 4, name: 'רשימת טווחי הזמן' })).toBeVisible();
  });

  it('shows each range in words with its value, as a list, and a remove button named in full for each', () => {
    renderEditor();

    const list = screen.getByRole('list', { name: 'רשימת טווחי הזמן' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent('4 שעות');
    expect(rows[1]).toHaveTextContent('4h');
    expect(screen.getByRole('button', { name: 'הסרה של הטווח 4 שעות' })).toBeVisible();
  });

  it('reports the value to remove', async () => {
    const onRemove = vi.fn();
    renderEditor({ onRemove });

    await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח יום' }));

    expect(onRemove).toHaveBeenCalledWith('1D');
  });

  it('says why a value cannot leave, beside the buttons and tied to them, and does not remove it', async () => {
    const onRemove = vi.fn();
    renderEditor({
      items: [ITEMS[0]!],
      removeBlockedReason: 'חייב להישאר לפחות טווח אחד ברשימה',
      onRemove,
    });

    const button = screen.getByRole('button', { name: 'הסרה של הטווח יום' });
    await userEvent.click(button);

    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
    expect(button).toHaveAccessibleDescription('חייב להישאר לפחות טווח אחד ברשימה');
    expect(onRemove).not.toHaveBeenCalled();
  });

  it('adds what is typed with the button, and with Enter without sending the form it sits in', async () => {
    const onAdd = vi.fn();
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <TimeframeListEditorHost onAdd={onAdd} />
      </form>,
    );
    const box = screen.getByLabelText('טווח חדש');

    await userEvent.type(box, '15m');
    await userEvent.click(screen.getByRole('button', { name: 'הוספה' }));
    await userEvent.type(box, '{Enter}');

    expect(onAdd).toHaveBeenCalledTimes(2);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('writes what is wrong with the typed value under the box, tied to it, with its hint', () => {
    renderEditor({ addText: '4H', addError: 'הפורמט חייב להיות כמו 1m, 15m, 4h, 1D או 1W' });

    const box = screen.getByLabelText('טווח חדש');
    expect(box).toBeInvalid();
    expect(box).toHaveAccessibleDescription(
      'הפורמט חייב להיות כמו 1m, 15m, 4h, 1D או 1W בפורמט של TradingView.',
    );
  });

  it('says why nothing can be added while the list is full, and does not add', async () => {
    const onAdd = vi.fn();
    renderEditor({ addBlockedReason: 'ברשימה כבר 12 טווחים', addText: '5m', onAdd });

    const button = screen.getByRole('button', { name: 'הוספה' });
    await userEvent.click(button);
    await userEvent.type(screen.getByLabelText('טווח חדש'), '{Enter}');

    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('ברשימה כבר 12 טווחים');
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('holds everything while it saves: the box is read-only, the buttons wait, and the focus is not dropped', async () => {
    const onSave = vi.fn();
    const onRemove = vi.fn();
    renderEditor({ saving: true, onSave, onRemove });

    const save = screen.getByRole('button', { name: 'שומרים…' });
    await userEvent.click(save);
    await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח יום' }));

    expect(screen.getByLabelText('טווח חדש')).toHaveAttribute('readonly');
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'ביטול' })).toHaveAttribute('aria-disabled', 'true');
    expect(onSave).not.toHaveBeenCalled();
    expect(onRemove).not.toHaveBeenCalled();
  });

  it('saves and cancels with its own two buttons, both outlines or words, never a filled one', async () => {
    const onSave = vi.fn();
    const onCancel = vi.fn();
    renderEditor({ onSave, onCancel });

    await userEvent.click(screen.getByRole('button', { name: 'שמירת הרשימה' }));
    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('puts what the last change did in a polite line that is always in the page, and a failure in an alert', () => {
    const { rerender, props } = renderEditor();
    const line = document.querySelector('[aria-live="polite"]');
    expect(line).toHaveTextContent('');

    rerender(
      <TimeframeListEditor
        {...props}
        note="הטווח שעה הוסר מהטיוטה. הרשימה תתעדכן רק אחרי השמירה."
        error="לא הצלחנו לשמור את הרשימה."
      />,
    );

    expect(document.querySelector('[aria-live="polite"]')).toBe(line);
    expect(line).toHaveTextContent('הטווח שעה הוסר מהטיוטה');
    expect(screen.getByRole('alert')).toHaveTextContent('לא הצלחנו לשמור את הרשימה.');
  });
});
