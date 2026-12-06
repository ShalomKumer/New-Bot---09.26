import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Connection } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import {
  createFakeBotsClient,
  sampleConnection,
  sampleConnectionAccount,
} from '../../test/fakeBotsClient.js';
import {
  createFakeProposalsClient,
  sampleLastProposal,
  sampleProposal,
} from '../../test/fakeProposalsClient.js';
import { waitForLoaded } from '../../test/loading.js';
import { renderApp } from '../../test/render.js';
import { LAST_DECISION_HEADING } from './botPageWords.js';
import { BotPage } from './BotPage.js';

// The dialogs are the shared one: jsdom has none, `test/dialogStandIn.ts` stands in for it. The dialog's own behaviour is in `BotPage.mode.test.tsx`.

const ID = 'conn-1';

const renderBot = ({
  connection = sampleConnection({ id: ID, mode: 'manual' }),
  waiting = [],
  last = null,
  route = `/bots/${ID}`,
  connectionError,
}: {
  connection?: Connection;
  waiting?: ReturnType<typeof sampleProposal>[];
  last?: ReturnType<typeof sampleLastProposal> | null;
  route?: string;
  /** The bot cannot be loaded: the API answers with this. */
  connectionError?: unknown;
} = {}) => {
  const botsClient = createFakeBotsClient();
  if (connectionError === undefined) botsClient.getConnection.mockResolvedValue(connection);
  else botsClient.getConnection.mockRejectedValue(connectionError);
  const proposalsClient = createFakeProposalsClient();
  proposalsClient.listWaiting.mockResolvedValue(waiting);
  proposalsClient.last.mockResolvedValue(last);
  renderApp(
    <Routes>
      <Route path="/bots/:id" element={<BotPage />} />
      <Route path="/bots" element={<p>my bots page</p>} />
      <Route path="/verify-email" element={<p>verify page</p>} />
      <Route path="*" element={<p>not found page</p>} />
    </Routes>,
    { route, botsClient, proposalsClient },
  );
  return { botsClient, proposalsClient };
};

/** The page's one polite live region: what a screen reader is told about a change that has no text of its own. */
const announcement = () => document.querySelector('.sr-only[aria-live]');

/** The buttons and links of the page that are filled (the orange ones): the page has exactly one, and it is the approval. */
const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    /\bbg-(cta|danger)\b/.test(element.className),
  );

/** The flag that says how the bot trades: the page's own, not the site's name in the bar (which says the same two words). */
const modeFlag = () => document.querySelector('main header span[tabindex="-1"]');

const APPROVE = { name: 'אישור הפקודה' } as const;
const SKIP = { name: 'דילוג על ההצעה' } as const;

describe('BotPage - the page of one bot', () => {
  describe('before the bot is shown', () => {
    it('shows a spinner, then the bot: the way back, its name, what it trades and where, and how', async () => {
      renderBot();

      expect(screen.getByRole('status')).toBeInTheDocument();
      await waitForLoaded();

      expect(screen.getByRole('link', { name: 'הבוטים שלי' })).toHaveAttribute('href', '/bots');
      expect(screen.getByRole('heading', { level: 1, name: 'BTC 1D · אסטרטגיה 1' })).toBeVisible();
      const facts = screen.getByText(/Binance/).closest('p');
      expect(facts).toHaveTextContent('BTCUSDT · 1D · Binance · חשבון בוט BTC');
      expect(screen.getByText('פעיל')).toBeInTheDocument();
      expect(modeFlag()).toHaveTextContent('מסחר ידני');
      expect(screen.getByRole('button', { name: 'שינוי מצב המסחר' })).toBeInTheDocument();
    });

    it('says "not found" for a bot that is not the person’s own, like one that does not exist', async () => {
      renderBot({ connectionError: new ApiError(404, 'NOT_FOUND', 'x') });

      expect(await screen.findByText('הדף לא נמצא')).toBeInTheDocument();
    });

    it('shows the page’s own error, with a way to try again, when the bot cannot be loaded', async () => {
      const { botsClient } = renderBot({
        connectionError: new ApiError(500, 'INTERNAL_ERROR', 'x'),
      });
      const retry = await screen.findByRole('button', { name: 'נסו שוב' });
      botsClient.getConnection.mockResolvedValue(sampleConnection({ id: ID, mode: 'manual' }));

      await userEvent.click(retry);

      expect(
        await screen.findByRole('heading', { level: 1, name: 'BTC 1D · אסטרטגיה 1' }),
      ).toBeVisible();
    });

    it('redirects to /verify-email when loading says the address is not verified', async () => {
      const botsClient = createFakeBotsClient();
      botsClient.getConnection.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
      renderApp(
        <Routes>
          <Route path="/bots/:id" element={<BotPage />} />
          <Route path="/verify-email" element={<p>verify page</p>} />
        </Routes>,
        { route: `/bots/${ID}`, botsClient },
      );

      expect(await screen.findByText('verify page')).toBeInTheDocument();
    });
  });

  describe('a manual bot with nothing waiting', () => {
    it('says so, has no card and no filled button', async () => {
      renderBot();
      await waitForLoaded();

      expect(screen.getByText(/אין עכשיו הצעה שממתינה לאישור/)).toBeInTheDocument();
      expect(screen.queryByRole('button', APPROVE)).not.toBeInTheDocument();
      expect(filledOnes()).toEqual([]);
    });
  });

  describe('the proposal card', () => {
    const waitingOne = () => renderBot({ waiting: [sampleProposal()] });

    it('names the act, its size and the price of the alert, and prints its two moments - never a countdown', async () => {
      waitingOne();

      const card = await screen.findByRole('region', { name: /הצעה לאישור: קנייה/ });
      expect(card).toHaveTextContent('קנייה של BTCUSDT: הבוט יקנה בפקודת שוק בכל היתרה');
      expect(card).toHaveTextContent(
        'מחיר האות: 45000.5. הפקודה היא פקודת שוק, והמילוי עשוי להיות במחיר שונה',
      );
      // The pair and the price are runs of their own, so a Latin word and a number do not tangle with the Hebrew around them.
      expect(within(card).getByText('BTCUSDT', { selector: 'p bdi' }).tagName).toBe('BDI');
      expect(within(card).getByText('45000.5')).toHaveClass('num');
      const moments = [...card.querySelectorAll('time')].map((time) =>
        time.getAttribute('datetime'),
      );
      // Two moments only: the alert, and from when the price may have changed. There is no deadline (ADR-11).
      expect(moments).toEqual(['2026-11-24T10:00:00.000Z', '2026-11-24T10:30:00.000Z']);
      expect(card.textContent).not.toMatch(/נותרו|נשארו|עוד \d+ (דקות|שעות)/);
    });

    it('says a sell sells all the coin', async () => {
      renderBot({ waiting: [sampleProposal({ side: 'sell' })] });

      const card = await screen.findByRole('region', { name: /הצעה לאישור: מכירה/ });
      expect(card).toHaveTextContent('מכירה של BTCUSDT: הבוט ימכור בפקודת שוק את כל הכמות');
    });

    it('has one filled button, the approval, beside the outline skip', async () => {
      waitingOne();

      const approve = await screen.findByRole('button', APPROVE);
      expect(filledOnes()).toEqual([approve]);
      expect(screen.getByRole('button', SKIP).className).not.toMatch(/bg-cta/);
    });

    it('does not warn about the price while it is fresh, and always says from when it may have changed', async () => {
      waitingOne();

      await screen.findByRole('button', APPROVE);
      expect(screen.queryByText(/עברו יותר מ-30 דקות מהאות/)).not.toBeInTheDocument();
      expect(screen.getByText('המחיר עשוי להיות שונה מהשעה')).toBeInTheDocument();
    });

    it('prints no deadline: it says the proposal has no time limit and what does close it (ADR-11)', async () => {
      waitingOne();

      const card = await screen.findByRole('region', { name: /הצעה לאישור: קנייה/ });
      expect(card).toHaveTextContent('אין לה מועד תפוגה: היא מחכה להחלטה שלכם.');
      expect(card).toHaveTextContent('אם תדלגו עליה, אם יגיע אות חדש, או אם הבוט יושהה או ישתנה');
      expect(card).not.toHaveTextContent('ההצעה תפוג');
    });

    it('warns that the price has changed once the server says so, and the approval stays open', async () => {
      renderBot({ waiting: [sampleProposal({ phase: 'price_may_have_changed' })] });

      expect(await screen.findByText(/עברו יותר מ-30 דקות מהאות/)).toBeVisible();
      expect(screen.getByRole('button', APPROVE)).not.toHaveAttribute('aria-disabled');
    });

    it('approves with ONE request, even when pressed twice in the same tick, and the card gives way to what became of it', async () => {
      const { proposalsClient } = waitingOne();
      proposalsClient.approve.mockResolvedValue(sampleProposal({ state: 'approved', phase: null }));
      const approve = await screen.findByRole('button', APPROVE);
      proposalsClient.listWaiting.mockResolvedValue([]);
      proposalsClient.last.mockResolvedValue(sampleLastProposal());

      // Two presses before the page can render the first as sending: only the guard in the hook can hold the second (a `fireEvent` renders in between).
      act(() => {
        approve.click();
        approve.click();
      });

      expect(await screen.findByRole('region', { name: 'ההחלטה האחרונה' })).toBeInTheDocument();
      expect(proposalsClient.approve).toHaveBeenCalledTimes(1);
      expect(proposalsClient.approve).toHaveBeenCalledWith('proposal-1');
      expect(screen.queryByRole('button', APPROVE)).not.toBeInTheDocument();
      // Nothing was sent from here to the exchange: the order is the worker's, and the page says so.
      expect(screen.getByText('הפקודה ממתינה לשליחה לבורסה')).toBeVisible();
      expect(announcement()).toHaveTextContent('האישור התקבל, הפקודה ממתינה לשליחה לבורסה');
    });

    it('puts the focus on the line of the last decision after an approval, since the button that was pressed is gone', async () => {
      const { proposalsClient } = waitingOne();
      proposalsClient.approve.mockResolvedValue(sampleProposal({ state: 'approved', phase: null }));
      const approve = await screen.findByRole('button', APPROVE);
      proposalsClient.listWaiting.mockResolvedValue([]);
      proposalsClient.last.mockResolvedValue(sampleLastProposal());

      await userEvent.click(approve);

      const line = await screen.findByText(/אישרתם את ההצעה האחרונה/);
      await waitFor(() => expect(line).toHaveFocus());
    });

    it('does not take the focus back later: a change of the mode after a decision leaves it on the mode’s flag', async () => {
      const { proposalsClient, botsClient } = renderBot({ waiting: [sampleProposal()] });
      proposalsClient.approve.mockResolvedValue(sampleProposal({ state: 'approved', phase: null }));
      const approve = await screen.findByRole('button', APPROVE);
      proposalsClient.listWaiting.mockResolvedValue([]);
      proposalsClient.last.mockResolvedValue(sampleLastProposal());
      await userEvent.click(approve);
      const line = await screen.findByText(/אישרתם את ההצעה האחרונה/);
      await waitFor(() => expect(line).toHaveFocus());
      const auto = sampleConnection({ id: ID, mode: 'auto' });
      botsClient.changeConnectionMode.mockResolvedValue(auto);
      botsClient.getConnection.mockResolvedValue(auto);

      await userEvent.click(screen.getByRole('button', { name: 'שינוי מצב המסחר' }));
      await userEvent.type(screen.getByLabelText('סיסמה נוכחית'), 'a-password{Enter}');

      await waitFor(() => expect(modeFlag()).toHaveFocus());
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(modeFlag()).toHaveFocus();
    });

    it('holds both buttons while the decision is sent: said unavailable, never disabled, and the other cannot be pressed', async () => {
      const { proposalsClient } = waitingOne();
      proposalsClient.approve.mockReturnValue(new Promise(() => undefined));
      const approve = await screen.findByRole('button', APPROVE);

      await userEvent.click(approve);

      expect(screen.getByRole('button', APPROVE)).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByRole('button', SKIP)).toHaveAttribute('aria-disabled', 'true');
      expect(document.querySelector('main [disabled]')).toBeNull();
      await userEvent.click(screen.getByRole('button', SKIP));
      expect(proposalsClient.skip).not.toHaveBeenCalled();
    });

    it('skips: nothing is sent, the card gives way to the last decision and the focus follows', async () => {
      const { proposalsClient } = waitingOne();
      proposalsClient.skip.mockResolvedValue(sampleProposal({ state: 'skipped', phase: null }));
      const skip = await screen.findByRole('button', SKIP);
      proposalsClient.listWaiting.mockResolvedValue([]);
      proposalsClient.last.mockResolvedValue(sampleLastProposal({ state: 'skipped', order: null }));

      await userEvent.click(skip);

      const line = await screen.findByText(/דילגתם על ההצעה האחרונה. לא נשלח דבר/);
      await waitFor(() => expect(line).toHaveFocus());
      expect(proposalsClient.approve).not.toHaveBeenCalled();
      expect(announcement()).toHaveTextContent('דילגתם על ההצעה');
    });

    it('says why an approval failed, in an alert, keeps the proposal and puts the focus back on the button', async () => {
      const { proposalsClient } = waitingOne();
      proposalsClient.approve.mockRejectedValue(new ApiError(503, 'PROPOSAL_NOT_RECORDED', 'raw'));
      const approve = await screen.findByRole('button', APPROVE);

      await userEvent.click(approve);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('האישור לא בוצע. ההחלטה לא בוצעה, כי אי אפשר היה לרשום אותה');
      expect(alert).not.toHaveTextContent('raw');
      await waitFor(() => expect(screen.getByRole('button', APPROVE)).toHaveFocus());
      expect(screen.getByRole('button', APPROVE)).not.toHaveAttribute('aria-disabled');
      // Pressed again: it is one more request, and it can work.
      proposalsClient.approve.mockResolvedValue(sampleProposal({ state: 'approved', phase: null }));
      proposalsClient.listWaiting.mockResolvedValue([]);
      proposalsClient.last.mockResolvedValue(sampleLastProposal());
      await userEvent.click(screen.getByRole('button', APPROVE));
      expect(await screen.findByRole('region', { name: 'ההחלטה האחרונה' })).toBeVisible();
      expect(proposalsClient.approve).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['PROPOSAL_NOT_WAITING', /ההחלטה נעשתה בינתיים/],
      ['PROPOSAL_NOT_TRADABLE', /הבוט לא יכול לסחור בהצעה הזו כרגע/],
    ])(
      'reads both the proposal and the last decision again after %s, and the words are said to a screen reader too',
      async (code, words) => {
        const { proposalsClient } = waitingOne();
        proposalsClient.approve.mockRejectedValue(new ApiError(409, code, 'raw'));
        const approve = await screen.findByRole('button', APPROVE);
        proposalsClient.listWaiting.mockClear();
        proposalsClient.last.mockClear();

        await userEvent.click(approve);

        await waitFor(() => expect(proposalsClient.last).toHaveBeenCalledTimes(1));
        expect(proposalsClient.listWaiting).toHaveBeenCalledTimes(1);
        expect(announcement()).toHaveTextContent(words);
      },
    );

    it('keeps the reason on the page, with the focus on it, when the proposal is gone after a refusal', async () => {
      const { proposalsClient } = waitingOne();
      proposalsClient.approve.mockRejectedValue(new ApiError(409, 'PROPOSAL_NOT_WAITING', 'raw'));
      const approve = await screen.findByRole('button', APPROVE);
      proposalsClient.listWaiting.mockResolvedValue([]);

      await userEvent.click(approve);

      await waitFor(() => expect(screen.queryByRole('button', APPROVE)).not.toBeInTheDocument());
      const line = screen.getByText(/^האישור לא בוצע\./, { selector: 'main p' });
      await waitFor(() => expect(line).toHaveFocus());
    });

    it('closes the approval, but never the skip, while the bot cannot trade', async () => {
      const { proposalsClient } = renderBot({
        connection: sampleConnection({ id: ID, mode: 'manual', status: 'paused' }),
        waiting: [sampleProposal()],
      });

      const approve = await screen.findByRole('button', APPROVE);
      expect(approve).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByText(/אי אפשר לאשר את ההצעה. אפשר לדלג עליה/)).toBeVisible();
      // The reason is read with the button, not only seen above it.
      expect(approve).toHaveAccessibleDescription(/הבוט לא פעיל כרגע/);
      await userEvent.click(approve);
      expect(proposalsClient.approve).not.toHaveBeenCalled();
      expect(screen.getByRole('button', SKIP)).not.toHaveAttribute('aria-disabled');
    });
  });

  describe('what became of the last decision', () => {
    it('shows an approval with what became of its order, in words chosen from the closed lists', async () => {
      renderBot({
        last: sampleLastProposal({
          order: { status: 'failed', skipReason: null, failureKind: 'insufficient_balance' },
        }),
      });

      expect(await screen.findByText(/אישרתם את ההצעה האחרונה: קנייה/)).toBeVisible();
      expect(screen.getByText(/הפקודה נכשלה: אין בתת-החשבון מספיק יתרה/)).toBeVisible();
    });

    it('never says "no trade" for an order that may have been sent', async () => {
      renderBot({
        last: sampleLastProposal({
          order: { status: 'unconfirmed', skipReason: null, failureKind: null },
        }),
      });

      expect(await screen.findByText(/ייתכן שנשלחה לבורסה: בדקו שם/)).toBeVisible();
    });

    it('shows an approval whose order ended skipped as skipped, not as done: the proposal says approved, the order says what happened', async () => {
      renderBot({
        last: sampleLastProposal({
          order: { status: 'skipped', skipReason: 'stale', failureKind: null },
        }),
      });

      expect(await screen.findByText(/הפקודה לא נשלחה: הפקודה לא נשלחה בזמן/)).toBeVisible();
    });

    it('says the order is not written yet, in its own words, when the worker has not written it', async () => {
      renderBot({ last: sampleLastProposal({ order: null }) });

      expect(await screen.findByText('הפקודה עוד לא נרשמה. היא תרשם ותישלח בקרוב')).toBeVisible();
    });

    it.each([
      ['skipped', /דילגתם על ההצעה האחרונה/],
      ['expired', /פגה בלי החלטה/],
      ['replaced', /אות חדש החליף את ההצעה האחרונה/],
      ['cancelled_out', /שני אותות הפוכים ביטלו זה את זה/],
      ['cancelled', /בוטלה, כי הבוט כבר לא יכול לסחור בה/],
    ] as const)('says a proposal that ended %s, with no order', async (state, words) => {
      renderBot({ last: sampleLastProposal({ state, phase: null, order: null }) });

      expect(await screen.findByText(words)).toBeVisible();
      // Only the card of the last decision: the list of the bot's orders, on the same page, has its own words about orders.
      const decision = screen
        .getByRole('heading', { level: 2, name: LAST_DECISION_HEADING })
        .closest('section') as HTMLElement;
      expect(within(decision).queryByText(/הפקודה/)).not.toBeInTheDocument();
    });

    it('says the decision was saved but the page could not be read again, when the read after a decision fails', async () => {
      const { proposalsClient } = renderBot({ waiting: [sampleProposal()] });
      proposalsClient.approve.mockResolvedValue(sampleProposal({ state: 'approved', phase: null }));
      const approve = await screen.findByRole('button', APPROVE);
      proposalsClient.listWaiting.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));

      await userEvent.click(approve);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'ההחלטה נשמרה, אבל לא הצלחנו לרענן',
      );
      expect(screen.queryByRole('button', APPROVE)).not.toBeInTheDocument();
    });
  });

  describe('the other modes', () => {
    it('says an automatic bot has no proposals, and has no card or filled button', async () => {
      renderBot({ connection: sampleConnection({ id: ID, mode: 'auto' }) });

      expect(
        await screen.findByText(/הבוט סוחר אוטומטית: כל אות הופך לפקודה בלי שתאשרו/),
      ).toBeVisible();
      expect(modeFlag()).toHaveTextContent('מסחר אוטומטי');
      expect(screen.queryByText(/אין עכשיו הצעה/)).not.toBeInTheDocument();
      expect(filledOnes()).toEqual([]);
    });

    it('says a bot made before the choice existed has none, honestly, and does not claim a mode', async () => {
      renderBot({ connection: sampleConnection({ id: ID }) });

      await waitForLoaded();
      expect(modeFlag()).toHaveTextContent('מצב המסחר לא נבחר');
      expect(screen.getByText(/לבוט הזה עוד לא נבחר מצב מסחר, ולכן הוא לא סוחר/)).toBeVisible();
      expect(modeFlag()).not.toHaveTextContent(/מסחר (ידני|אוטומטי)/);
    });

    it('says what stops a bot in the words of the bots page, and the serious note about the account being theirs', async () => {
      renderBot({
        connection: sampleConnection({
          id: ID,
          mode: 'manual',
          account: sampleConnectionAccount({ isUsable: false }),
        }),
      });

      expect(await screen.findByText(/האתר לא מצליח להתחבר לתת-החשבון/)).toBeVisible();
      expect(screen.getByRole('note')).toHaveTextContent('באחריותך');
    });

    it('says that the new key is fine and that the bot stays off, for a bot the system stopped for its key', async () => {
      renderBot({
        connection: sampleConnection({
          id: ID,
          mode: 'manual',
          status: 'paused',
          pauseReason: 'key_rejected',
        }),
      });

      expect(
        await screen.findByText('המפתח החדש עבר בדיקה. הבוט שלך נשאר כבוי עד שתפעיל אותו בעצמך.'),
      ).toBeVisible();
      expect(screen.getByRole('note')).toHaveTextContent('באחריותך');
    });
  });
});
