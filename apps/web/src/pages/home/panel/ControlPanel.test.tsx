import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Connection } from '../../../api/botsClient.js';
import { ApiError, NetworkError } from '../../../api/http.js';
import { NETWORK_ERROR_MESSAGE } from '../../../api/messages.js';
import { HOME_NOTICE, HOME_PENDING_NOTICE } from '../../../home/content.js';
import {
  EMPTY_FIGURE_LABELS,
  EMPTY_FIGURES_NOTE,
  EMPTY_TABLE_NOTE,
  HOME_EMPTY_LINE,
  TABLE_HEADS,
} from '../../../home/panelContent.js';
import {
  LOST_LINK_SUMMARY,
  STRATEGY_BACK_SUMMARY,
  STRATEGY_OFF_NOTE,
} from '../../../lib/bots/botWords.js';
import { SITE_NAME } from '../../../lib/site.js';
import { botOf, realMoney } from '../../../test/everyBot.js';
import {
  createFakeBotNumbersClient,
  type FakeBotNumbersClient,
} from '../../../test/fakeBotNumbersClient.js';
import { createFakeBotsClient } from '../../../test/fakeBotsClient.js';
import { renderApp } from '../../../test/render.js';
import { expectServiceNotice } from '../../../test/serviceNotice.js';
import { PRICE_WORDS, PROMISES } from '../../../test/words.js';
import { ControlPanel, type ControlPanelProps } from './ControlPanel.js';

/** A bot of the given state under a name of its own, so that a row and a note can be told apart. */
const named = (id: string, name: string, connection: Connection): Connection => ({
  ...connection,
  id,
  bot:
    connection.bot === null
      ? null
      : { ...connection.bot, name, symbol: 'ETHUSDT', timeframe: '4h' },
  account: { ...connection.account, label: `תת-חשבון ${name}` },
});

const RUNNING = named('c1', 'ETH סווינג', botOf('active', 'active', true));
const OFF = named('c2', 'BTC מגמה', botOf('paused', 'active', true));
const RUNNING_TOO = named('c3', 'SOL קצר', botOf('active', 'active', true));

const renderPanel = (
  bots: readonly Connection[] | 'never',
  props: Partial<ControlPanelProps> = {},
  botNumbersClient: FakeBotNumbersClient = createFakeBotNumbersClient(),
) => {
  const botsClient = createFakeBotsClient();
  if (bots === 'never') botsClient.listConnections.mockReturnValue(new Promise(() => undefined));
  else botsClient.listConnections.mockResolvedValue(realMoney(bots));
  renderApp(<ControlPanel displayName="נועה" documentsPending={false} {...props} />, {
    botsClient,
    botNumbersClient,
  });
  return botsClient;
};

const main = () => within(screen.getByRole('main'));

/** The list of the card of the state of the bots: its four tiles. */
const statusList = () =>
  within(screen.getByRole('region', { name: 'מצב הבוטים' })).getByRole('list');

/** The four statistics as `{label: count}`. */
const stats = () => {
  const list = statusList();
  return Object.fromEntries(
    within(list)
      .getAllByRole('listitem')
      .map((item) => {
        const [label, count] = [...item.querySelectorAll('p')].map((p) => p.textContent ?? '');
        return [label, count];
      }),
  );
};

/** The line under the greeting, "N מתוך M הבוטים פעילים". */
const summary = () =>
  main().queryByText(
    (_content, element) =>
      element?.tagName === 'P' && /מתוך.*הבוטים פעילים/.test(element.textContent),
  );

describe('ControlPanel - the bots (docs/design/home.md, "The control panel", the "רשימה" layout)', () => {
  it('greets the person in the page’s one heading and says how many of their bots are running', async () => {
    renderPanel([RUNNING, OFF, RUNNING_TOO]);

    expect(await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' })).toBeVisible();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('שלום, נועה');
    expect(summary()).toHaveTextContent('2 מתוך 3 הבוטים פעילים');
    expectServiceNotice(HOME_NOTICE, main());
  });

  it('keeps the tab saying the site’s name: a greeting by name would stay in the history of a shared device (S9)', async () => {
    renderPanel([RUNNING]);

    await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' });
    await waitFor(() => expect(document.title).toBe(SITE_NAME));
    expect(document.title).not.toContain('נועה');
  });

  it('counts the bots from their real state: how many, how many run, how many do not, how many need attention', async () => {
    renderPanel([RUNNING, OFF, RUNNING_TOO]);

    await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' });
    expect(stats()).toEqual({ בוטים: '3', פעילים: '2', 'לא פעילים': '1', 'דורשים טיפול': '0' });
    // No problem, so no red edge and no warning on the card that counts them.
    const list = statusList();
    const attention = within(list).getAllByRole('listitem')[3] as HTMLElement;
    expect(attention.className).not.toMatch(/border-down/);
    expect(attention.querySelector('svg')).toBeNull();
  });

  it('draws the robot beside the count of all the bots, and every icon of the statistics is decoration', async () => {
    renderPanel([RUNNING, OFF]);

    await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' });
    const list = statusList();
    const cards = within(list).getAllByRole('listitem');
    // The first card holds the robot (Tabler: a rectangle for the head, an antenna, a body and two eyes drawn as dots).
    expect(cards[0]?.querySelectorAll('svg')).toHaveLength(1);
    expect(cards[0]?.querySelector('svg path[d="M12 2v2"]')).not.toBeNull();
    for (const svg of list.querySelectorAll('svg'))
      expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows each bot as a row: the strategy, "ETHUSDT · 4h · Binance · the sub-account", its state as an icon and a word, and a link that names the bot', async () => {
    renderPanel([RUNNING, OFF]);

    const running = (await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' })).closest(
      'li',
    ) as HTMLElement;
    expect(running).toHaveTextContent('ETHUSDT · 4h · Binance · תת-חשבון ETH סווינג');
    expect(within(running).getByText('פעיל')).toBeVisible();
    // The pair and the timeframe are set apart, left to right.
    expect(within(running).getByText('ETHUSDT')).toHaveClass('num');
    // The link leads to the page of THAT bot (turning off and deleting stay on the bots page).
    const details = within(running).getByRole('link', { name: 'פרטים על הבוט ETH סווינג' });
    expect(details).toHaveAttribute('href', '/bots/c1');
    expect(details).toHaveTextContent('פרטים');

    const off = screen
      .getByRole('heading', { level: 3, name: 'BTC מגמה' })
      .closest('li') as HTMLElement;
    expect(within(off).getByText('לא פעיל')).toBeVisible();
    // A state is an icon and a word: both pills carry an icon.
    expect(running.querySelector('svg')).not.toBeNull();
    expect(off.querySelector('svg')).not.toBeNull();
  });

  it('has one h1, one h2 for each section (the money and the bots), one h3 for each card of the money and each bot, and no level skipped', async () => {
    renderPanel([RUNNING, OFF, RUNNING_TOO]);

    await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' });
    await screen.findByRole('heading', { level: 3, name: 'היתרה לפי בוט' });
    const levels = within(screen.getByRole('main'))
      .getAllByRole('heading')
      .map((heading) => heading.tagName);
    expect(levels).toEqual(['H1', 'H2', 'H3', 'H3', 'H2', 'H3', 'H3', 'H3']);
    expect(screen.getByRole('region', { name: 'הבוטים שלי' })).toBeInTheDocument();
  });

  it('has no button and nothing unavailable: the page links to a bot, it does not turn one on or off (a bot that stops leaves a position unmanaged)', async () => {
    renderPanel([RUNNING, OFF]);

    await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' });
    expect(main().queryAllByRole('button')).toEqual([]);
    expect(main().queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.getByRole('main').querySelector('[disabled], [aria-disabled]')).toBeNull();
    for (const list of document.querySelectorAll('ul, ol'))
      expect(list).toHaveAttribute('role', 'list');
  });

  it('promises nothing and shows no figure of money or result, whatever the words come from', async () => {
    renderPanel([RUNNING, OFF, RUNNING_TOO]);

    await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' });
    // The word of a column, "פוזיציה פתוחה, עלות" - what a bot paid for the coin it holds - is the cost of a position, not a price of the site: it is
    // taken out before the list of price words is applied (the site's own claim of free or paid is what that list guards).
    const text = (screen.getByRole('main').textContent ?? '').split(TABLE_HEADS.position).join('');
    expect(text).not.toMatch(PROMISES);
    expect(text).not.toMatch(PRICE_WORDS);
    expect(text).not.toMatch(/[$₪€%]/);
  });
});

describe('ControlPanel - a bot that needs attention', () => {
  const STRATEGY_OFF = named(
    'c4',
    'ETH סווינג',
    botOf('paused', 'paused', true, 'strategy_deactivated'),
  );
  const NO_LINK = named('c5', 'BTC מגמה', botOf('active', 'active', false));

  it('puts a note for each strategy an admin switched off, naming its bot, and one note for a lost link', async () => {
    renderPanel([STRATEGY_OFF, NO_LINK, RUNNING_TOO]);

    await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' });
    const note = main().getByText(
      (_c, element) =>
        element?.tagName === 'P' && element.textContent === `ETH סווינג. ${STRATEGY_OFF_NOTE}`,
    );
    expect(
      within(note.parentElement as HTMLElement).getByRole('link', {
        name: 'ניהול הבוט ETH סווינג',
      }),
    ).toHaveAttribute('href', '/bots');
    expect(main().getAllByText(LOST_LINK_SUMMARY)).toHaveLength(1);
    // The row links to the bot's own page and its note to the bots page, each naming the bot.
    expect(main().getAllByRole('link', { name: 'ניהול הבוט ETH סווינג' })).toHaveLength(1);
    for (const link of main().getAllByRole('link', { name: 'פרטים על הבוט ETH סווינג' }))
      expect(link).toHaveAttribute('href', '/bots/c4');
  });

  it('says it in the pill too, in words: "האסטרטגיה הושבתה" and "אין קישוריות", never "פעיל"', async () => {
    renderPanel([STRATEGY_OFF, NO_LINK, RUNNING_TOO]);

    const off = (await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' })).closest(
      'li',
    ) as HTMLElement;
    expect(within(off).getByText('האסטרטגיה הושבתה')).toBeVisible();
    expect(within(off).queryByText('פעיל')).not.toBeInTheDocument();
    const lost = screen
      .getByRole('heading', { level: 3, name: 'BTC מגמה' })
      .closest('li') as HTMLElement;
    expect(within(lost).getByText('אין קישוריות')).toBeVisible();
    expect(within(lost).queryByText('פעיל')).not.toBeInTheDocument();
  });

  it('counts them under "דורשים טיפול", with the red edge and the warning, and keeps the notes out of the announcements (they are the page, not an event)', async () => {
    renderPanel([STRATEGY_OFF, NO_LINK, RUNNING_TOO]);

    await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' });
    expect(stats()).toEqual({ בוטים: '3', פעילים: '1', 'לא פעילים': '0', 'דורשים טיפול': '2' });
    const list = statusList();
    const attention = within(list).getAllByRole('listitem')[3] as HTMLElement;
    expect(attention.className).toMatch(/border-down/);
    expect(attention.querySelector('svg')).not.toBeNull();
    expect(main().queryAllByRole('alert')).toEqual([]);
  });

  it('counts a bot the system disabled as needing attention, says "מושבת", and does not show the reason a server gave (S4)', async () => {
    const disabled = {
      ...named('c6', 'ETH סווינג', botOf('disabled', 'active', true)),
      disabledReason: 'text from the exchange that must stay on the bots page',
    };
    renderPanel([disabled, RUNNING_TOO]);

    const row = (await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' })).closest(
      'li',
    ) as HTMLElement;
    expect(within(row).getByText('מושבת')).toBeVisible();
    expect(stats()['דורשים טיפול']).toBe('1');
    expect(screen.getByRole('main').textContent).not.toContain('must stay on the bots page');
  });

  it('tells a person whose strategy came back that their bot stays off until they turn it on, and counts it as not running', async () => {
    const back = named('c7', 'ETH סווינג', botOf('paused', 'active', true, 'strategy_deactivated'));
    renderPanel([back, RUNNING_TOO]);

    await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' });
    expect(main().getByText(STRATEGY_BACK_SUMMARY)).toBeVisible();
    expect(stats()).toEqual({ בוטים: '2', פעילים: '1', 'לא פעילים': '1', 'דורשים טיפול': '0' });
  });
});

// Decided by the user on 2026-11-22 (the wording approved the same day): from two bots whose strategy was switched off the panel says it
// once - the count, why, the names - and one link, and a single bot keeps its own note.
describe('ControlPanel - several strategies switched off, said once', () => {
  const stopped = (id: string, name: string) =>
    named(id, name, botOf('paused', 'paused', true, 'strategy_deactivated'));
  const BECAUSE = 'כי האסטרטגיה שלהם הושבתה על ידי מנהל ואינה שולחת יותר אותות קנייה ומכירה';

  /** The note whose words start with the count, and the paragraph's own text. */
  const groupedNote = async () =>
    main().findByText(
      (_content, element) => element?.tagName === 'P' && element.textContent.includes(BECAUSE),
    );

  it('names two strategies in one note: the count, why, "A ו-B", and one link to the bots', async () => {
    renderPanel([stopped('a', 'BTC מגמה'), stopped('b', 'ETH סווינג'), RUNNING_TOO]);

    const note = await groupedNote();
    expect(note.textContent).toBe(`2 בוטים הופסקו, ${BECAUSE}: BTC מגמה ו-ETH סווינג.`);
    expect(
      within(note.parentElement as HTMLElement).getByRole('link', { name: 'הבוטים שלי' }),
    ).toHaveAttribute('href', '/bots');
    // One note, not one for each: the words of the single bot's note are not on the page.
    expect(main().queryAllByText(new RegExp(STRATEGY_OFF_NOTE.slice(0, 20)))).toHaveLength(0);
  });

  it('joins three with a comma and "ו-" before the last', async () => {
    renderPanel([stopped('a', 'A א'), stopped('b', 'B ב'), stopped('c', 'C ג')]);

    expect((await groupedNote()).textContent).toBe(`3 בוטים הופסקו, ${BECAUSE}: A א, B ב ו-C ג.`);
  });

  it('names three and counts the rest: "ועוד בוט אחד" and "ועוד 2 בוטים"', async () => {
    renderPanel(['A', 'B', 'C', 'D'].map((name, index) => stopped(`s${index}`, name)));

    expect((await groupedNote()).textContent).toBe(
      `4 בוטים הופסקו, ${BECAUSE}: A, B, C ועוד בוט אחד.`,
    );
  });

  it('counts two more for five bots', async () => {
    renderPanel(['A', 'B', 'C', 'D', 'E'].map((name, index) => stopped(`s${index}`, name)));

    expect((await groupedNote()).textContent).toBe(
      `5 בוטים הופסקו, ${BECAUSE}: A, B, C ועוד 2 בוטים.`,
    );
  });

  it('sets the count and every name apart, so that a comma beside a name that begins in Latin letters stays where it was written', async () => {
    renderPanel([stopped('a', 'BTC 1D · מגמה'), stopped('b', 'ETH 4h · סווינג')]);

    const note = await groupedNote();
    const isolated = [...note.querySelectorAll('bdi')].map((element) => element.textContent);
    expect(isolated).toEqual(['2', 'BTC 1D · מגמה', 'ETH 4h · סווינג']);
    // A name reads right to left, as it does in the row of its bot: `<bdi>` alone would take the direction of its first Latin letter.
    const [count, ...names] = [...note.querySelectorAll('bdi')];
    expect(count).not.toHaveAttribute('dir');
    expect(names.map((element) => element.getAttribute('dir'))).toEqual(['rtl', 'rtl']);
  });

  it('names a strategy that is gone from the catalog once, however many bots were on strategies like it', async () => {
    renderPanel([
      { ...stopped('a', 'x'), bot: null },
      { ...stopped('b', 'y'), bot: null },
    ]);

    expect((await groupedNote()).textContent).toBe(`2 בוטים הופסקו, ${BECAUSE}: אסטרטגיה שהוסרה.`);
  });

  it('keeps one bot on its own note, naming it, with the link that names the bot', async () => {
    renderPanel([stopped('a', 'ETH סווינג'), RUNNING_TOO]);

    await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' });
    expect(
      main().getByText(
        (_c, element) =>
          element?.tagName === 'P' && element.textContent === `ETH סווינג. ${STRATEGY_OFF_NOTE}`,
      ),
    ).toBeInTheDocument();
    expect(main().queryByText(new RegExp(BECAUSE))).toBeNull();
  });

  it('says it in the one region that is on the page before the bots arrive, and not as a region of its own', async () => {
    renderPanel([stopped('a', 'A'), stopped('b', 'B')]);

    const region = (await groupedNote()).closest('[role="status"]') as HTMLElement;
    expect(region).not.toBeNull();
    expect(region.querySelectorAll('[role="status"], [role="alert"]')).toHaveLength(0);
  });

  it('still shows a row and a pill for every bot, and the count of the ones that need attention', async () => {
    renderPanel([stopped('a', 'A'), stopped('b', 'B'), RUNNING_TOO]);

    await groupedNote();
    expect(within(screen.getByRole('table')).getAllByText('האסטרטגיה הושבתה')).toHaveLength(2);
    expect(stats()).toEqual({ בוטים: '3', פעילים: '1', 'לא פעילים': '0', 'דורשים טיפול': '2' });
  });
});

describe('ControlPanel - documents waiting and no bots yet', () => {
  it('asks a person whose documents changed to accept them, with the one orange button, and leaves the bots open but not the strategies', async () => {
    renderPanel([RUNNING, OFF], { documentsPending: true });

    await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' });
    expect(main().getByText(HOME_PENDING_NOTICE)).toBeVisible();
    const accept = main().getByRole('link', { name: 'לאישור המסמכים' });
    expect(accept).toHaveAttribute('href', '/legal/accept');
    const orange = main()
      .getAllByRole('link')
      .filter((link) => /\bbg-cta\b/.test(link.className));
    expect(orange).toEqual([accept]);
    expect(main().queryByRole('link', { name: 'התחברות לאסטרטגיה' })).not.toBeInTheDocument();
  });

  // Version 2 of the design canvas of 2026-12-11, chosen by the owner: the home with no bots looks like the home with bots, empty, and the first
  // step is the orange button by the greeting.
  it('shows the first step to a person with no bots: the line under the greeting, and "התחברות לאסטרטגיה" as the one orange button, by the greeting', async () => {
    renderPanel([]);

    expect(await screen.findByText(HOME_EMPTY_LINE)).toBeVisible();
    const orange = main()
      .getAllByRole('link')
      .filter((link) => /\bbg-cta\b/.test(link.className));
    expect(orange).toHaveLength(1);
    expect(orange[0]).toHaveAccessibleName('התחברות לאסטרטגיה');
    expect(orange[0]).toHaveAttribute('href', '/strategies');
    // It stands in the row of the greeting, after the heading.
    expect(orange[0]?.parentElement).toContainElement(screen.getByRole('heading', { level: 1 }));
    // No "0 of 0" under the greeting.
    expect(summary()).toBeNull();
    expect(main().queryByRole('list', { name: 'סיכום הבוטים' })).not.toBeInTheDocument();
  });

  it('puts the same way into the empty table too, outlined and not orange: one filled button for a screen', async () => {
    renderPanel([]);

    await screen.findByText(HOME_EMPTY_LINE);
    const section = within(screen.getByRole('region', { name: 'הבוטים שלי' }));
    expect(section.getByText(EMPTY_TABLE_NOTE)).toBeVisible();
    const link = section.getByRole('link', { name: 'התחברות לאסטרטגיה' });
    expect(link).toHaveAttribute('href', '/strategies');
    expect(link.className).not.toMatch(/\bbg-cta\b/);
    expect(link.className).toContain('border-line-strong');
    // The heads are a drawing: no table with nothing in it.
    expect(section.queryByRole('table')).toBeNull();
  });

  it('draws the money of the home empty: the heading, four figures that say "אין עדיין", the empty balance by bot, and the state of the bots as zero', async () => {
    const numbersClient = createFakeBotNumbersClient();
    renderPanel([], {}, numbersClient);

    await screen.findByText(HOME_EMPTY_LINE);
    expect(screen.getByRole('heading', { level: 2, name: 'הכסף בבוטים' })).toBeVisible();
    const figures = within(
      screen.getByRole('list', { name: 'יתרה, פוזיציות פתוחות, תוצאה סגורה ועסקאות' }),
    ).getAllByRole('listitem');
    expect(figures).toHaveLength(4);
    EMPTY_FIGURE_LABELS.forEach((label, index) => {
      expect(figures[index]).toHaveTextContent(label);
      // The dash is for the eyes; what is said is "אין עדיין", and no figure is invented - not even a zero.
      expect(figures[index]?.querySelector('[aria-hidden="true"]')).toHaveTextContent('—');
      expect(figures[index]).toHaveTextContent('אין עדיין');
      expect(figures[index]?.textContent).not.toMatch(/\d/);
    });
    expect(main().getByText(EMPTY_FIGURES_NOTE)).toBeVisible();
    const byBot = screen.getByRole('region', { name: 'היתרה לפי בוט' });
    expect(byBot).toHaveTextContent('כבר מהבוט הראשון');
    expect(within(byBot).queryByRole('img')).toBeNull();
    // The state of the bots is the real count: zero of each.
    expect(stats()).toEqual({ בוטים: '0', פעילים: '0', 'לא פעילים': '0', 'דורשים טיפול': '0' });
    // There is no bot to ask about: the numbers are never asked for.
    expect(numbersClient.forPerson).not.toHaveBeenCalled();
  });

  it('keeps the heading levels of the page with bots: one h1, the money as an h2 with two h3 cards, and the bots as an h2', async () => {
    renderPanel([]);

    await screen.findByText(HOME_EMPTY_LINE);
    const levels = within(screen.getByRole('main'))
      .getAllByRole('heading')
      .map((heading) => heading.tagName);
    expect(levels).toEqual(['H1', 'H2', 'H3', 'H3', 'H2']);
  });

  it('leaves out the way to a door that is shut: documents waiting and no bots shows only the documents’ button, and the empty home all the same', async () => {
    renderPanel([], { documentsPending: true });

    expect(await screen.findByText(HOME_EMPTY_LINE)).toBeVisible();
    expect(main().getByRole('link', { name: 'לאישור המסמכים' })).toBeVisible();
    expect(main().queryByRole('link', { name: 'התחברות לאסטרטגיה' })).not.toBeInTheDocument();
    // The documents' button is the one orange one.
    expect(
      main()
        .getAllByRole('link')
        .filter((link) => /\bbg-cta\b/.test(link.className)),
    ).toHaveLength(1);
    expect(main().getByText(EMPTY_TABLE_NOTE)).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: 'הכסף בבוטים' })).toBeVisible();
  });

  it('treats a person with only play-market bots as a person with no bots: the home shows real money only', async () => {
    const playOnly = botOf('active', 'active', true);
    const botsClient = createFakeBotsClient();
    botsClient.listConnections.mockResolvedValue([playOnly]);
    renderApp(<ControlPanel displayName="נועה" documentsPending={false} />, { botsClient });

    expect(await screen.findByText(HOME_EMPTY_LINE)).toBeVisible();
    expect(main().getAllByRole('link', { name: 'התחברות לאסטרטגיה' })).toHaveLength(2);
    expect(stats()).toEqual({ בוטים: '0', פעילים: '0', 'לא פעילים': '0', 'דורשים טיפול': '0' });
  });
});

describe('ControlPanel - while the bots load, and when they could not be loaded', () => {
  it('shows the heading of the section and the icon and the word while it waits, and nothing that comes from the bots', async () => {
    renderPanel('never', { documentsPending: true });

    expect(await screen.findByText('טוען', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'הבוטים שלי' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('שלום, נועה');
    expect(summary()).toBeNull();
    expect(main().queryByRole('list', { name: 'סיכום הבוטים' })).not.toBeInTheDocument();
    // While the bots load nothing says there are none: no line, no button, no empty money.
    expect(main().queryByText(HOME_EMPTY_LINE)).not.toBeInTheDocument();
    expect(main().queryByRole('link', { name: 'התחברות לאסטרטגיה' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 2, name: 'הכסף בבוטים' }),
    ).not.toBeInTheDocument();
    // What does not depend on the bots is already there.
    expect(main().getByText(HOME_PENDING_NOTICE)).toBeVisible();
  });

  it('says in words chosen by the error’s code that they could not be loaded, and offers a retry where a retry can succeed', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.listConnections.mockRejectedValue(new NetworkError());
    renderApp(<ControlPanel displayName="נועה" documentsPending={false} />, { botsClient });

    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeVisible();
    expect(screen.getByRole('button', { name: 'נסו שוב' })).toBeVisible();
    // A failure is not "no bots": no button to the strategies, so the retry is the page's one orange button.
    expect(main().queryByRole('link', { name: 'התחברות לאסטרטגיה' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 2, name: 'הכסף בבוטים' }),
    ).not.toBeInTheDocument();
  });

  it('shows no summary, no statistics and no note about bots after a failure: never "0 of 0" and never "no problems"', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.listConnections.mockRejectedValue(new NetworkError());
    renderApp(<ControlPanel displayName="נועה" documentsPending={true} />, { botsClient });

    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeVisible();
    expect(summary()).toBeNull();
    expect(main().queryByRole('list', { name: 'סיכום הבוטים' })).not.toBeInTheDocument();
    expect(main().queryByText(LOST_LINK_SUMMARY)).not.toBeInTheDocument();
    expect(main().queryByText(HOME_EMPTY_LINE)).not.toBeInTheDocument();
    // The note about documents does not depend on the bots, so it stays.
    expect(main().getByText(HOME_PENDING_NOTICE)).toBeVisible();
  });

  it('moves focus to the heading of the section when the retry is pressed, and the heading is still there, with focus, when the retry finds no bots (A3)', async () => {
    const user = userEvent.setup();
    const botsClient = createFakeBotsClient();
    botsClient.listConnections.mockRejectedValueOnce(new NetworkError());
    botsClient.listConnections.mockResolvedValue([]);
    renderApp(<ControlPanel displayName="נועה" documentsPending={false} />, { botsClient });

    await user.click(await screen.findByRole('button', { name: 'נסו שוב' }));

    const heading = screen.getByRole('heading', { level: 2, name: 'הבוטים שלי' });
    expect(heading).toHaveFocus();
    expect(await screen.findByText(HOME_EMPTY_LINE)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
    // The same heading, never replaced, so focus did not fall to the top of the document.
    expect(screen.getByRole('heading', { level: 2, name: 'הבוטים שלי' })).toBe(heading);
    expect(heading).toHaveFocus();
    expect(botsClient.listConnections).toHaveBeenCalledTimes(2);
  });

  // Decided by the user on 2026-11-22: the card of every page that did not load has sad Or over it, the control panel's too; the card of
  // the home page has no way home (it is the way home), and the page's one orange button stays the only one.
  it('shows the card with sad Or over it, centred, with no "לדף הבית": the home page is where it would lead', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.listConnections.mockRejectedValue(new NetworkError());
    renderApp(<ControlPanel displayName="נועה" documentsPending={false} />, { botsClient });

    await screen.findByText(NETWORK_ERROR_MESSAGE);
    const card = document.querySelector('[data-load-error]') as HTMLElement;
    expect(card).toHaveClass('mx-auto');
    expect(card.closest('section')).toHaveAccessibleName('הבוטים שלי');
    expect(card.querySelector('[data-or="peek"]')).toHaveAttribute('data-mood', 'sad');
    expect(card.querySelector('[data-or="peek"]')).toHaveAttribute('aria-hidden', 'true');
    expect(within(card).queryByRole('link', { name: 'לדף הבית' })).toBeNull();
    // Orange: the retry is the card's one button.
    expect(screen.getByRole('button', { name: 'נסו שוב' })).toHaveClass('bg-cta');
  });

  it('keeps the one orange button of the page when documents wait: the retry of the card is an outline', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.listConnections.mockRejectedValue(new NetworkError());
    renderApp(<ControlPanel displayName="נועה" documentsPending={true} />, { botsClient });

    await screen.findByText(NETWORK_ERROR_MESSAGE);
    expect(screen.getByRole('button', { name: 'נסו שוב' })).not.toHaveClass('bg-cta');
    const orange = [...document.querySelectorAll('main .bg-cta')];
    expect(orange).toHaveLength(1);
    expect(orange[0]).toHaveTextContent('לאישור המסמכים');
  });

  it('leaves the focus with the page: the retry puts it on the section’s heading and the card does not take it to the page’s heading', async () => {
    const user = userEvent.setup();
    const botsClient = createFakeBotsClient();
    botsClient.listConnections.mockRejectedValueOnce(new NetworkError());
    botsClient.listConnections.mockResolvedValue(realMoney([RUNNING]));
    renderApp(<ControlPanel displayName="נועה" documentsPending={false} />, { botsClient });

    await user.click(await screen.findByRole('button', { name: 'נסו שוב' }));

    await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' });
    expect(screen.getByRole('heading', { level: 2, name: 'הבוטים שלי' })).toHaveFocus();
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus();
  });

  it('offers no retry for an answer a second try would not change, and never shows the server’s own words (S4)', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.listConnections.mockRejectedValue(
      new ApiError(429, 'TOO_MANY_REQUESTS', 'text from the server that must not be shown'),
    );
    renderApp(<ControlPanel displayName="נועה" documentsPending={false} />, { botsClient });

    await screen.findByRole('heading', { level: 2, name: 'הבוטים שלי' });
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
    expect(screen.getByRole('main').textContent).not.toContain('must not be shown');
  });
});

// What the browser walk of 2026-11-17 found, pinned so that it does not come back.
describe('ControlPanel - two things the walk found', () => {
  it('keeps the state pill as small as its words on a phone: in a card it sits beside the name in a flex row and is never stretched', async () => {
    renderPanel([RUNNING]);

    const card = (await screen.findByRole('heading', { level: 3, name: 'ETH סווינג' })).closest(
      'li',
    ) as HTMLElement;
    const pill = within(card).getByText('פעיל').closest('span') as HTMLElement;
    expect(pill.parentElement).toHaveClass('flex', 'justify-between');
    expect(pill.className).not.toMatch(/\bw-full\b|\bflex-1\b/);
  });

  it('starts the link of a note at the start of the line: the base class of a text action centres itself in a flex column, so the link is not a child of one', async () => {
    renderPanel([
      named('c4', 'ETH סווינג', botOf('paused', 'paused', true, 'strategy_deactivated')),
    ]);

    const link = (
      await screen.findAllByRole('link', { name: 'ניהול הבוט ETH סווינג' })
    )[0] as HTMLElement;
    const note = link.closest('[class*="rounded-alert"]') as HTMLElement;
    expect(note).not.toBeNull();
    expect(link.parentElement?.className ?? '').not.toMatch(/\bflex\b/);
  });
});

// What the accessibility review of 2026-11-17 found: what a screen reader does with a page whose notes arrive after the load.
describe('ControlPanel - what a screen reader gets', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('has the region that speaks the notes on the page BEFORE the bots arrive, so that a note that comes in above the reading place is announced, not missed', async () => {
    const botsClient = createFakeBotsClient();
    let deliver: (connections: Connection[]) => void = () => undefined;
    botsClient.listConnections.mockReturnValue(
      new Promise<Connection[]>((resolve) => {
        deliver = resolve;
      }),
    );
    renderApp(<ControlPanel displayName="נועה" documentsPending={false} />, { botsClient });
    const before = main().getAllByRole('status');

    await act(async () => {
      deliver([named('c4', 'ETH סווינג', botOf('paused', 'paused', true, 'strategy_deactivated'))]);
    });

    const note = await screen.findByText(
      (_c, element) =>
        element?.tagName === 'P' && element.textContent === `ETH סווינג. ${STRATEGY_OFF_NOTE}`,
    );
    const region = note.closest('[role="status"]') as HTMLElement;
    expect(region).not.toBeNull();
    // The same element was already on the page while the bots loaded: that is what makes the screen reader speak what arrives in it.
    expect(before).toContain(region);
    // And the notes inside it do not speak twice: none of them is a region of its own.
    expect(region.querySelectorAll('[role="status"], [role="alert"]')).toHaveLength(0);
  });

  it('speaks a strategy that came back the same way, in the one region, and not as a region of its own', async () => {
    renderPanel([
      named('c7', 'ETH סווינג', botOf('paused', 'active', true, 'strategy_deactivated')),
    ]);

    const note = await screen.findByText(STRATEGY_BACK_SUMMARY);
    const region = note.closest('[role="status"]') as HTMLElement;
    expect(region.querySelectorAll('[role="status"], [role="alert"]')).toHaveLength(0);
  });

  it('does not move focus when the refresh of a long load is pressed: the button stays, so there is no reason to leave it (only the retry of an error moves focus to the heading)', () => {
    vi.useFakeTimers();
    const botsClient = renderPanel('never');

    act(() => {
      vi.advanceTimersByTime(8000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'רענון' }));

    expect(botsClient.listConnections).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('heading', { level: 2, name: 'הבוטים שלי' })).not.toHaveFocus();
    // The refresh is still there to press again.
    expect(screen.getByRole('button', { name: 'רענון' })).toBeInTheDocument();
  });
});
