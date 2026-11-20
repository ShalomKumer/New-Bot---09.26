import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '../../api/http.js';
import { NETWORK_ERROR_MESSAGE } from '../../api/messages.js';
import { createFakeBotsClient, sampleTimeframes } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { TimeframeField, type TimeframeFieldProps } from './TimeframeField.js';
import { DIGITS_ERROR, FORMAT_ERROR } from './timeframeContent.js';

/** The form around the field: it holds the value, as the create page and the panel do. */
const Host = ({
  initial = '',
  onValue,
  ...props
}: { readonly initial?: string; readonly onValue?: (value: string) => void } & Partial<
  Pick<TimeframeFieldProps, 'editorHeading' | 'keepsUnlisted' | 'locked' | 'error'>
>) => {
  const [value, setValue] = useState(initial);
  return (
    <TimeframeField
      value={value}
      onChange={(next) => {
        setValue(next);
        onValue?.(next);
      }}
      editorHeading={2}
      keepsUnlisted={false}
      {...props}
    />
  );
};

const renderField = (props: Parameters<typeof Host>[0] = {}, client = createFakeBotsClient()) => {
  renderApp(<Host {...props} />, { botsClient: client });
  return client;
};

const select = () => screen.getByRole('combobox', { name: 'טווח זמן' });
const optionTexts = () => screen.getAllByRole('option').map((option) => option.textContent);
const announcement = () =>
  document.querySelector('[aria-live="polite"][aria-atomic="true"]')?.textContent ?? '';

const openEditor = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'עריכת הרשימה' }));
  return screen.getByRole('heading', { name: 'רשימת טווחי הזמן' });
};

describe('TimeframeField', () => {
  describe('the select', () => {
    it('offers the list the server keeps, each range in words with its value, after the placeholder', async () => {
      renderField();

      await waitFor(() =>
        expect(optionTexts()).toEqual([
          'בחרו טווח זמן',
          'יום · 1D',
          '4 שעות · 4h',
          'שעה · 1h',
          '30 דקות · 30m',
        ]),
      );
    });

    it('is held while the list loads, says so, and offers the value the form holds meanwhile', async () => {
      const client = createFakeBotsClient();
      client.admin.getTimeframes.mockReturnValue(new Promise(() => undefined));
      renderField({ initial: '4h' }, client);

      expect(await screen.findByText('טוענים את רשימת הטווחים…')).toBeVisible();
      expect(select()).toHaveAttribute('aria-disabled', 'true');
      expect(optionTexts()).toContain('4 שעות · 4h');
      expect(screen.queryByRole('button', { name: 'עריכת הרשימה' })).toBeNull();
    });

    it('says when the list could not be loaded, and tries again on a press', async () => {
      const client = createFakeBotsClient();
      client.admin.getTimeframes.mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'x'));
      renderField({}, client);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'לא הצלחנו לטעון את רשימת הטווחים',
      );
      // A list that cannot be read does not stop a strategy from being made: the usual four are offered, and the list cannot be edited.
      expect(optionTexts()).toEqual([
        'בחרו טווח זמן',
        'יום · 1D',
        '4 שעות · 4h',
        'שעה · 1h',
        '30 דקות · 30m',
      ]);
      expect(select()).not.toHaveAttribute('aria-disabled');
      expect(screen.queryByRole('button', { name: 'עריכת הרשימה' })).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: 'לנסות שוב' }));

      await waitFor(() => expect(optionTexts()).toContain('יום · 1D'));
      expect(screen.queryByRole('alert')).toBeNull();
      expect(client.admin.getTimeframes).toHaveBeenCalledTimes(2);
    });

    it('reports a choice to the form', async () => {
      const onValue = vi.fn();
      renderField({ onValue });
      await screen.findByRole('option', { name: 'יום · 1D' });

      await userEvent.selectOptions(select(), '4h');

      expect(onValue).toHaveBeenCalledWith('4h');
      expect(select()).toHaveValue('4h');
    });

    it('says what is wrong with the choice, tied to the select', async () => {
      renderField({ error: 'נא לבחור טווח זמן' });

      expect(await screen.findByRole('combobox', { name: 'טווח זמן' })).toHaveAccessibleDescription(
        'נא לבחור טווח זמן',
      );
    });

    it('holds the choice and the editor while the form is sent', async () => {
      renderField({ locked: true });

      await screen.findByRole('option', { name: 'יום · 1D' });
      expect(select()).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByRole('button', { name: 'עריכת הרשימה' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    });
  });

  describe('a value the strategy already holds', () => {
    it('that the list does not offer stays on offer, last, and is marked', async () => {
      renderField({ initial: '2h', keepsUnlisted: true });

      await waitFor(() => expect(optionTexts().at(-1)).toBe('שעתיים · 2h · לא ברשימה'));
      expect(select()).toHaveValue('2h');
    });

    it('written in lower case by an old strategy is the list’s own value, not one that left', async () => {
      renderField({ initial: '1d', keepsUnlisted: true });

      await waitFor(() => expect(select()).toHaveValue('1D'));
      expect(screen.queryByText(/לא ברשימה/)).toBeNull();
    });
  });

  describe('the editor of the list', () => {
    it('is closed at first, and a hidden container is in the page for the button to point at', async () => {
      renderField();

      const toggle = await screen.findByRole('button', { name: 'עריכת הרשימה' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      const controlled = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
      expect(controlled).not.toBeNull();
      expect(controlled).not.toBeVisible();
    });

    it('opens on the list as it is, with a heading of the level the page asks for', async () => {
      renderField({ editorHeading: 4 });

      await openEditor();

      expect(screen.getByRole('button', { name: 'עריכת הרשימה' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      expect(screen.getByRole('heading', { level: 4, name: 'רשימת טווחי הזמן' })).toBeVisible();
      const rows = within(screen.getByRole('list', { name: 'רשימת טווחי הזמן' })).getAllByRole(
        'listitem',
      );
      expect(rows).toHaveLength(4);
    });

    it('changes only a draft: nothing is saved and the select does not change until "שמירת הרשימה"', async () => {
      const client = renderField();
      await openEditor();

      await userEvent.type(screen.getByLabelText('טווח חדש'), '15m');
      await userEvent.click(screen.getByRole('button', { name: 'הוספה' }));
      await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח שעה' }));

      expect(client.admin.saveTimeframes).not.toHaveBeenCalled();
      expect(optionTexts()).not.toContain('15 דקות · 15m');
      expect(optionTexts()).toContain('שעה · 1h');
    });

    it('adds a value where its length belongs, says so politely, and keeps the focus in the box to go on', async () => {
      renderField();
      await openEditor();
      const box = screen.getByLabelText('טווח חדש');

      await userEvent.type(box, '2h');
      await userEvent.click(screen.getByRole('button', { name: 'הוספה' }));

      const rows = within(screen.getByRole('list', { name: 'רשימת טווחי הזמן' })).getAllByRole(
        'listitem',
      );
      expect(rows.map((row) => row.textContent)).toEqual([
        expect.stringContaining('יום'),
        expect.stringContaining('4 שעות'),
        expect.stringContaining('שעתיים'),
        expect.stringContaining('שעה'),
        expect.stringContaining('30 דקות'),
      ]);
      expect(
        screen.getByText('הטווח שעתיים נוסף לטיוטה. הרשימה תתעדכן רק אחרי השמירה.'),
      ).toBeVisible();
      expect(box).toHaveFocus();
      expect(box).toHaveValue('');
    });

    it('adds with Enter in the box, and does not send the form around it', async () => {
      const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
      renderApp(
        <form onSubmit={onSubmit}>
          <Host />
        </form>,
        { botsClient: createFakeBotsClient() },
      );
      await openEditor();

      await userEvent.type(screen.getByLabelText('טווח חדש'), '15m{Enter}');

      expect(screen.getByText(/הטווח 15 דקות נוסף לטיוטה/)).toBeVisible();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('says what is wrong with a value, keeps the draft and leaves the focus in the box', async () => {
      renderField();
      await openEditor();
      const box = screen.getByLabelText('טווח חדש');

      for (const [typed, message] of [
        ['', 'נא להזין טווח זמן'],
        ['4H', FORMAT_ERROR],
        ['1000m', DIGITS_ERROR],
        ['4h', 'הטווח הזה כבר ברשימה'],
        ['60m', 'הטווח הזה כבר ברשימה'],
      ] as const) {
        await userEvent.clear(box);
        if (typed !== '') await userEvent.type(box, typed);
        await userEvent.click(screen.getByRole('button', { name: 'הוספה' }));

        expect(box, typed).toBeInvalid();
        expect(box, typed).toHaveAccessibleDescription(expect.stringContaining(message));
        expect(box, typed).toHaveFocus();
      }
      expect(
        within(screen.getByRole('list', { name: 'רשימת טווחי הזמן' })).getAllByRole('listitem'),
      ).toHaveLength(4);
    });

    it('says what is wrong with a typed value aloud too, since the focus is in the box already and its description would not be read again', async () => {
      renderField();
      await openEditor();

      await userEvent.type(screen.getByLabelText('טווח חדש'), '4H');
      await userEvent.click(screen.getByRole('button', { name: 'הוספה' }));

      expect(announcement()).toContain(FORMAT_ERROR);
    });

    it('names every button so that the name contains the word that is seen on it (label in name, WCAG 2.5.3)', async () => {
      renderField();
      await openEditor();

      for (const button of screen.getAllByRole('button')) {
        const seen = button.textContent?.trim() ?? '';
        const name = button.getAttribute('aria-label');
        if (name !== null && seen !== '') expect(name, seen).toContain(seen);
      }
    });

    it('removes a value, says so politely, and puts the focus on the button of the row that took its place', async () => {
      renderField();
      await openEditor();

      await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח 4 שעות' }));

      expect(
        screen.getByText('הטווח 4 שעות הוסר מהטיוטה. הרשימה תתעדכן רק אחרי השמירה.'),
      ).toBeVisible();
      expect(screen.queryByRole('button', { name: 'הסרה של הטווח 4 שעות' })).toBeNull();
      expect(screen.getByRole('button', { name: 'הסרה של הטווח שעה' })).toHaveFocus();
    });

    it('puts the focus on the row before it when the last row is removed', async () => {
      renderField();
      await openEditor();

      await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח 30 דקות' }));

      expect(screen.getByRole('button', { name: 'הסרה של הטווח שעה' })).toHaveFocus();
    });

    it('keeps at least one: the last value cannot leave, and the button says why', async () => {
      const client = createFakeBotsClient();
      client.admin.getTimeframes.mockResolvedValue(sampleTimeframes({ timeframes: ['1D', '4h'] }));
      renderField({}, client);
      await openEditor();
      await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח 4 שעות' }));

      const last = screen.getByRole('button', { name: 'הסרה של הטווח יום' });
      await userEvent.click(last);

      expect(last).toHaveAttribute('aria-disabled', 'true');
      expect(last).toHaveAccessibleDescription('חייב להישאר לפחות טווח אחד ברשימה');
      expect(screen.getByRole('button', { name: 'הסרה של הטווח יום' })).toBeVisible();
    });

    it('has room for twelve: the thirteenth cannot be added, and the button says why', async () => {
      const twelve = ['1M', '1W', '3D', '2D', '1D', '12h', '4h', '2h', '1h', '30m', '15m', '5m'];
      const client = createFakeBotsClient();
      client.admin.getTimeframes.mockResolvedValue(sampleTimeframes({ timeframes: twelve }));
      renderField({}, client);
      await openEditor();

      const add = screen.getByRole('button', { name: 'הוספה' });
      await userEvent.type(screen.getByLabelText('טווח חדש'), '1m');
      await userEvent.click(add);

      expect(add).toHaveAttribute('aria-disabled', 'true');
      expect(add).toHaveAccessibleDescription('ברשימה כבר 12 טווחים');
      expect(
        within(screen.getByRole('list', { name: 'רשימת טווחי הזמן' })).getAllByRole('listitem'),
      ).toHaveLength(12);
    });

    it('saves the draft, offers it in the select, closes, announces it and puts the focus on the select', async () => {
      const client = renderField();
      await openEditor();
      await userEvent.type(screen.getByLabelText('טווח חדש'), '2h');
      await userEvent.click(screen.getByRole('button', { name: 'הוספה' }));

      await userEvent.click(screen.getByRole('button', { name: 'שמירת הרשימה' }));

      await waitFor(() => expect(optionTexts()).toContain('שעתיים · 2h'));
      expect(client.admin.saveTimeframes).toHaveBeenCalledWith(['1D', '4h', '2h', '1h', '30m']);
      expect(screen.queryByRole('heading', { name: 'רשימת טווחי הזמן' })).toBeNull();
      expect(screen.getByRole('button', { name: 'עריכת הרשימה' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      expect(select()).toHaveFocus();
      expect(announcement()).toContain('הרשימה נשמרה.');
    });

    it('holds itself while it saves: the choice is held, the box is read-only and the buttons wait', async () => {
      const client = createFakeBotsClient();
      client.admin.saveTimeframes.mockReturnValue(new Promise(() => undefined));
      renderField({}, client);
      await openEditor();

      await userEvent.click(screen.getByRole('button', { name: 'שמירת הרשימה' }));

      expect(await screen.findByRole('button', { name: 'שומרים…' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      expect(screen.getByLabelText('טווח חדש')).toHaveAttribute('readonly');
      expect(select()).toHaveAttribute('aria-disabled', 'true');
      await userEvent.click(screen.getByRole('button', { name: 'שומרים…' }));
      expect(client.admin.saveTimeframes).toHaveBeenCalledTimes(1);
    });

    it('says in an alert inside the editor when the save failed, and keeps the draft and the editor open', async () => {
      const client = createFakeBotsClient();
      client.admin.saveTimeframes.mockRejectedValue(new NetworkError());
      renderField({}, client);
      await openEditor();
      await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח שעה' }));

      await userEvent.click(screen.getByRole('button', { name: 'שמירת הרשימה' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE);
      expect(screen.getByRole('heading', { name: 'רשימת טווחי הזמן' })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'הסרה של הטווח שעה' })).toBeNull();
      expect(optionTexts()).toContain('שעה · 1h');
    });

    it('drops the draft on "ביטול" without asking, gives the focus back to the button that opened it, and opens clean next time', async () => {
      const client = renderField();
      await openEditor();
      await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח שעה' }));

      await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));

      const toggle = screen.getByRole('button', { name: 'עריכת הרשימה' });
      expect(screen.queryByRole('heading', { name: 'רשימת טווחי הזמן' })).toBeNull();
      expect(toggle).toHaveFocus();
      expect(client.admin.saveTimeframes).not.toHaveBeenCalled();
      await userEvent.click(toggle);
      expect(screen.getByRole('button', { name: 'הסרה של הטווח שעה' })).toBeVisible();
    });
  });

  describe('a value that leaves the list while the form holds it', () => {
    it('clears the choice on the create page, and says so', async () => {
      const onValue = vi.fn();
      renderField({ initial: '1h', keepsUnlisted: false, onValue });
      await waitFor(() => expect(select()).toHaveValue('1h'));
      await openEditor();
      await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח שעה' }));

      await userEvent.click(screen.getByRole('button', { name: 'שמירת הרשימה' }));

      await waitFor(() => expect(select()).toHaveValue(''));
      expect(onValue).toHaveBeenLastCalledWith('');
      expect(
        screen.getByText('הטווח שעה הוסר מהרשימה, ולכן הבחירה בטופס התנקתה. בחרו טווח אחר.'),
      ).toBeVisible();
      expect(announcement()).toContain('הבחירה בטופס התנקתה');
      await userEvent.selectOptions(select(), '4h');
      // The line in the page goes; the announcer, which says it once to a screen reader, is outside the page's own words.
      expect(screen.queryByRole('status')).toBeNull();
    });

    it('does not touch a strategy that exists: its value stays selected and is marked "לא ברשימה"', async () => {
      const onValue = vi.fn();
      renderField({ initial: '1h', keepsUnlisted: true, onValue });
      await waitFor(() => expect(select()).toHaveValue('1h'));
      await openEditor();
      await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח שעה' }));

      await userEvent.click(screen.getByRole('button', { name: 'שמירת הרשימה' }));

      await waitFor(() => expect(optionTexts().at(-1)).toBe('שעה · 1h · לא ברשימה'));
      expect(select()).toHaveValue('1h');
      expect(onValue).not.toHaveBeenCalled();
    });

    it('leaves a choice that stays in the list as it is', async () => {
      const onValue = vi.fn();
      renderField({ initial: '1D', onValue });
      await waitFor(() => expect(select()).toHaveValue('1D'));
      await openEditor();
      await userEvent.click(screen.getByRole('button', { name: 'הסרה של הטווח שעה' }));

      await userEvent.click(screen.getByRole('button', { name: 'שמירת הרשימה' }));

      await waitFor(() => expect(optionTexts()).not.toContain('שעה · 1h'));
      expect(select()).toHaveValue('1D');
      expect(onValue).not.toHaveBeenCalled();
    });
  });
});
