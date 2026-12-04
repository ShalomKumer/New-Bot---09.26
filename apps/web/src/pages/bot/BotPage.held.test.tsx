import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Connection } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import type { ExchangeOutageView } from '../../api/exchangeStatusClient.js';
import type { HeldOrderView } from '../../api/heldOrdersClient.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import {
  createFakeBotsClient,
  sampleConnection,
  sampleConnectionAccount,
} from '../../test/fakeBotsClient.js';
import {
  createFakeExchangeStatusClient,
  sampleOutage,
} from '../../test/fakeExchangeStatusClient.js';
import { createFakeHeldOrdersClient, sampleHeldOrder } from '../../test/fakeHeldOrdersClient.js';
import { createFakeProposalsClient, sampleProposal } from '../../test/fakeProposalsClient.js';
import { waitForLoaded } from '../../test/loading.js';
import { renderApp } from '../../test/render.js';
import { BotPage } from './BotPage.js';

// The order that waits for its owner after its exchange did not answer (docs/engine.md, ADR-7): its card on the bot's page, for a manual bot
// AND an automatic one, and what the page does while the exchange is not working.

const ID = 'conn-1';

const renderBot = ({
  connection = sampleConnection({ id: ID, mode: 'auto' }),
  held = [sampleHeldOrder({ connectionId: ID })],
  waiting = [],
  outages = [],
}: {
  connection?: Connection;
  held?: HeldOrderView[];
  waiting?: ReturnType<typeof sampleProposal>[];
  outages?: ExchangeOutageView[];
} = {}) => {
  const botsClient = createFakeBotsClient();
  botsClient.getConnection.mockResolvedValue(connection);
  const proposalsClient = createFakeProposalsClient();
  proposalsClient.listWaiting.mockResolvedValue(waiting);
  const heldOrdersClient = createFakeHeldOrdersClient();
  heldOrdersClient.list.mockResolvedValue(held);
  const exchangeStatusClient = createFakeExchangeStatusClient();
  exchangeStatusClient.outages.mockResolvedValue(outages);
  // Signed in with a verified address, as whoever reaches this page is: the number on the bar asks too.
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  renderApp(
    <Routes>
      <Route path="/bots/:id" element={<BotPage />} />
      <Route path="*" element={<p>another page</p>} />
    </Routes>,
    {
      route: `/bots/${ID}`,
      client,
      botsClient,
      proposalsClient,
      heldOrdersClient,
      exchangeStatusClient,
    },
  );
  return { proposalsClient, heldOrdersClient, exchangeStatusClient };
};

const SEND = { name: 'שליחת הפקודה עכשיו' } as const;
const DISMISS = { name: 'ויתור על הפקודה' } as const;
const APPROVE = { name: 'אישור הפקודה' } as const;

const card = () => screen.getByRole('region', { name: /פקודה שמחכה להחלטה שלכם/ });
const announcement = () => document.querySelector('.sr-only[aria-live]');
const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    /\bbg-(cta|danger)\b/.test(element.className),
  );

describe('BotPage - an order that waits for its owner', () => {
  describe('the card', () => {
    it('names the act, the pair and the size, says why it did not happen, and prints the moments - never a countdown', async () => {
      renderBot();
      await waitForLoaded();

      const region = card();
      expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent(
        'פקודה שמחכה להחלטה שלכם: מכירה BTCUSDT',
      );
      expect(region).toHaveTextContent('הבוט ימכור בפקודת שוק את כל הכמות שבתת-החשבון.');
      expect(region).toHaveTextContent(
        'הפקודה לא בוצעה בגלל תקלה בקשר עם הבורסה, והיא לא תישלח בלי החלטה שלכם.',
      );
      expect(region).toHaveTextContent(
        'הפקודה היא פקודת שוק, והמילוי עשוי להיות במחיר שונה ממחיר האות.',
      );
      expect(region).toHaveTextContent('אין לה מועד תפוגה');
      expect(
        [...region.querySelectorAll('time')].map((time) => time.getAttribute('datetime')),
      ).toEqual(['2026-11-26T10:00:00.000Z', '2026-11-26T10:10:00.000Z']);
      expect(within(region).getByRole('button', SEND)).toBeInTheDocument();
      expect(within(region).getByRole('button', DISMISS)).toBeInTheDocument();
      // The exchange's own text is never shown (S4), and no price is invented.
      expect(region).not.toHaveTextContent('מחיר האות:');
    });

    it('says, for a key the exchange refused, that the bot was stopped for it and the order never sent - and never blames a fault in the connection', async () => {
      renderBot({
        held: [sampleHeldOrder({ connectionId: ID, reason: 'key_rejected' })],
        connection: sampleConnection({
          id: ID,
          mode: 'auto',
          status: 'paused',
          pauseReason: 'key_rejected',
          account: sampleConnectionAccount({ isUsable: false }),
        }),
      });
      await waitForLoaded();

      const region = card();
      expect(region).toHaveTextContent(
        'הבורסה דחתה את המפתח של הבוט, ולכן הבוט נעצר והפקודה לא נשלחה. היא לא תישלח בלי החלטה שלכם.',
      );
      expect(region).not.toHaveTextContent('תקלה בקשר עם הבורסה');
      expect(region).toHaveTextContent('אין לה מועד תפוגה');
      // The bot is already paused, so "if the bot is paused" is not what would close it.
      expect(region).not.toHaveTextContent('יושהה');
    });

    it.each(['exchange_failures', 'too_old', 'owner_decides', 'unwatched'] as const)(
      'says the connection words for %s, as it did before the reason existed',
      async (reason) => {
        renderBot({ held: [sampleHeldOrder({ connectionId: ID, reason })] });
        await waitForLoaded();

        expect(card()).toHaveTextContent('בגלל תקלה בקשר עם הבורסה');
        expect(card()).not.toHaveTextContent('דחתה את המפתח');
      },
    );

    it('is on an AUTOMATIC bot too, beside the line that says it has no proposals', async () => {
      renderBot({ connection: sampleConnection({ id: ID, mode: 'auto' }) });
      await waitForLoaded();

      expect(card()).toBeInTheDocument();
      // The rule comes before the card that is its exception, so the two never read as a contradiction.
      expect(
        screen.getByText(/הבוט סוחר אוטומטית/).compareDocumentPosition(card()) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(filledOnes()).toEqual([within(card()).getByRole('button', SEND)]);
    });

    it('is on a manual bot too, where nothing else waits', async () => {
      renderBot({ connection: sampleConnection({ id: ID, mode: 'manual' }) });
      await waitForLoaded();

      expect(card()).toBeInTheDocument();
    });

    it('shows only the orders of this bot, never another bot’s', async () => {
      renderBot({ held: [sampleHeldOrder({ connectionId: 'another-bot' })] });
      await waitForLoaded();

      expect(screen.queryByRole('region', { name: /פקודה שמחכה/ })).not.toBeInTheDocument();
    });

    it('shows the page’s own error when the waiting orders cannot be read: a decision must never be hidden', async () => {
      const botsClient = createFakeBotsClient();
      botsClient.getConnection.mockResolvedValue(sampleConnection({ id: ID, mode: 'auto' }));
      const heldOrdersClient = createFakeHeldOrdersClient();
      heldOrdersClient.list.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      renderApp(
        <Routes>
          <Route path="/bots/:id" element={<BotPage />} />
        </Routes>,
        { route: `/bots/${ID}`, botsClient, heldOrdersClient },
      );

      expect(await screen.findByRole('button', { name: 'נסו שוב' })).toBeInTheDocument();
    });
  });

  describe('sending and giving up', () => {
    it('sends with ONE request, even when pressed twice in the same tick, and says it waits to be sent', async () => {
      const { heldOrdersClient } = renderBot();
      await waitForLoaded();
      let answer!: () => void;
      heldOrdersClient.resume.mockReturnValue(
        new Promise<void>((resolve) => {
          answer = resolve;
        }),
      );
      heldOrdersClient.list.mockResolvedValue([]);

      const send = screen.getByRole('button', SEND);
      // Two presses before the page can render the first as sending: only the guard in the hook can hold the second (a `fireEvent` renders in between).
      act(() => {
        send.click();
        send.click();
      });
      expect(heldOrdersClient.resume).toHaveBeenCalledTimes(1);
      expect(heldOrdersClient.resume).toHaveBeenCalledWith('held-1');
      answer();

      await waitFor(() =>
        expect(screen.queryByRole('region', { name: /פקודה שמחכה/ })).not.toBeInTheDocument(),
      );
      const line = screen.getByText('ההחלטה התקבלה, והפקודה ממתינה לשליחה לבורסה', {
        selector: 'p',
      });
      await waitFor(() => expect(line).toHaveFocus());
      await waitFor(() => expect(announcement()).toHaveTextContent('הפקודה ממתינה לשליחה לבורסה'));
      // Never "sent": the order went back to the queue.
      expect(line.textContent).not.toMatch(/נשלחה/);
    });

    it('gives up: nothing is sent, the card gives way to the line, which takes the focus', async () => {
      const { heldOrdersClient } = renderBot();
      await waitForLoaded();
      heldOrdersClient.dismiss.mockResolvedValue();
      heldOrdersClient.list.mockResolvedValue([]);

      await userEvent.click(screen.getByRole('button', DISMISS));

      expect(heldOrdersClient.dismiss).toHaveBeenCalledWith('held-1');
      const line = await screen.findByText('ויתרתם על הפקודה. לא נשלח דבר', { selector: 'p' });
      await waitFor(() => expect(line).toHaveFocus());
      expect(heldOrdersClient.resume).not.toHaveBeenCalled();
    });

    it('asks the bar’s number again after a decision', async () => {
      const { heldOrdersClient } = renderBot();
      await waitForLoaded();
      heldOrdersClient.dismiss.mockResolvedValue();
      const before = heldOrdersClient.list.mock.calls.length;
      heldOrdersClient.list.mockResolvedValue([]);

      await userEvent.click(screen.getByRole('button', DISMISS));

      // The page reads its own, and so does the sign on the bar.
      await waitFor(() =>
        expect(heldOrdersClient.list.mock.calls.length).toBeGreaterThanOrEqual(before + 2),
      );
    });

    it('holds both buttons while the decision is sent: said unavailable, never disabled, and the other cannot be pressed', async () => {
      const { heldOrdersClient } = renderBot();
      await waitForLoaded();
      heldOrdersClient.resume.mockReturnValue(new Promise<void>(() => {}));

      await userEvent.click(screen.getByRole('button', SEND));

      for (const button of [
        screen.getByRole('button', SEND),
        screen.getByRole('button', DISMISS),
      ]) {
        expect(button).toHaveAttribute('aria-disabled', 'true');
        expect(button).not.toBeDisabled();
      }
      await userEvent.click(screen.getByRole('button', DISMISS));
      expect(heldOrdersClient.dismiss).not.toHaveBeenCalled();
    });

    it.each([
      ['HELD_ORDER_NOT_WAITING', 409, /כבר לא מחכה להחלטה/],
      ['HELD_ORDER_NOT_TRADABLE', 409, /הבוט לא יכול לבצע/],
      ['HELD_ORDER_SUPERSEDED', 409, /הגיע אות חדש/],
      ['NOT_FOUND', 404, /./],
    ] as const)(
      'reads the page again when the order is not what was shown (%s), and the words stay for whoever reads them',
      async (code, status, words) => {
        const { heldOrdersClient } = renderBot();
        await waitForLoaded();
        heldOrdersClient.resume.mockRejectedValue(new ApiError(status, code, 'x'));
        const before = heldOrdersClient.list.mock.calls.length;
        heldOrdersClient.list.mockResolvedValue([]);

        await userEvent.click(screen.getByRole('button', SEND));

        await waitFor(() =>
          expect(heldOrdersClient.list.mock.calls.length).toBeGreaterThan(before),
        );
        await waitFor(() => expect(announcement()).toHaveTextContent(words));
        await waitFor(() =>
          expect(screen.queryByRole('region', { name: /פקודה שמחכה/ })).not.toBeInTheDocument(),
        );
        // The card took its alert with it: the reason stays on the page, where whoever sees it reads it, and the focus is not lost.
        const line = screen.getByText(/^השליחה לא בוצעה\./, { selector: 'main p' });
        await waitFor(() => expect(line).toHaveFocus());
      },
    );

    it('adds no second line when the card is still there after the reread: its own alert says why', async () => {
      const { heldOrdersClient } = renderBot();
      await waitForLoaded();
      heldOrdersClient.resume.mockRejectedValue(new ApiError(409, 'HELD_ORDER_NOT_TRADABLE', 'x'));
      const before = heldOrdersClient.list.mock.calls.length;

      await userEvent.click(screen.getByRole('button', SEND));

      await waitFor(() => expect(heldOrdersClient.list.mock.calls.length).toBeGreaterThan(before));
      expect(await within(card()).findByRole('alert')).toHaveTextContent(/הבוט לא יכול לבצע/);
      expect(
        [...document.querySelectorAll('main p')].filter(
          (p) =>
            p.textContent?.startsWith('השליחה לא בוצעה.') === true && p.closest('section') === null,
        ),
      ).toEqual([]);
      expect(screen.getByRole('button', SEND)).toHaveFocus();
    });

    it('never says a decision was saved when the reread after a refusal fails', async () => {
      const { heldOrdersClient } = renderBot();
      await waitForLoaded();
      heldOrdersClient.resume.mockRejectedValue(new ApiError(409, 'HELD_ORDER_SUPERSEDED', 'x'));
      heldOrdersClient.list.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));

      await userEvent.click(screen.getByRole('button', SEND));

      expect(await screen.findByText(/לא הצלחנו לרענן את הדף/)).toBeVisible();
      expect(document.querySelector('main')?.textContent).not.toContain('ההחלטה נשמרה');
      const line = screen.getByText(/^השליחה לא בוצעה\./, { selector: 'main p' });
      await waitFor(() => expect(line).toHaveFocus());
    });

    it.each([
      ['ORDER_DECISION_NOT_RECORDED', 503, /לא בוצעה, כי אי אפשר היה לרשום/],
      ['TOO_MANY_REQUESTS', 429, /./],
    ] as const)(
      'keeps the card and puts the focus back on the button when the decision could not be taken (%s)',
      async (code, status, words) => {
        const { heldOrdersClient } = renderBot();
        await waitForLoaded();
        heldOrdersClient.dismiss.mockRejectedValue(new ApiError(status, code, 'x'));

        await userEvent.click(screen.getByRole('button', DISMISS));

        const alert = await within(card()).findByRole('alert');
        expect(alert).toHaveTextContent(words);
        expect(alert).toHaveTextContent('הוויתור לא בוצע.');
        await waitFor(() => expect(screen.getByRole('button', DISMISS)).toHaveFocus());
      },
    );

    it('keeps the card, and reads the exchange again, when the exchange is not answering', async () => {
      const { heldOrdersClient, exchangeStatusClient } = renderBot();
      await waitForLoaded();
      heldOrdersClient.resume.mockRejectedValue(new ApiError(409, 'EXCHANGE_NOT_ANSWERING', 'x'));
      exchangeStatusClient.outages.mockResolvedValue([sampleOutage({ connectionIds: [ID] })]);

      await userEvent.click(screen.getByRole('button', SEND));

      expect(await within(card()).findByRole('alert')).toHaveTextContent(
        'השליחה לא בוצעה. יש כרגע תקלה בקשר עם הבורסה',
      );
      await waitFor(() =>
        expect(screen.getByRole('button', SEND)).toHaveAttribute('aria-disabled'),
      );
      expect(screen.getByRole('button', SEND)).toHaveFocus();
      expect(screen.getByRole('button', DISMISS)).not.toHaveAttribute('aria-disabled');
    });
  });

  describe('when the order cannot be sent now', () => {
    it('closes sending, never giving up, while the bot cannot trade, and says why with the button', async () => {
      renderBot({ connection: sampleConnection({ id: ID, mode: 'auto', status: 'paused' }) });
      await waitForLoaded();

      const send = screen.getByRole('button', SEND);
      expect(send).toHaveAttribute('aria-disabled', 'true');
      expect(send).toHaveAccessibleDescription(/הבוט לא פעיל כרגע/);
      expect(screen.getByRole('button', DISMISS)).not.toHaveAttribute('aria-disabled');
    });

    it('tells, for the order of a refused key whose key is not replaced yet, what to do first, with the button; giving up stays open', async () => {
      renderBot({
        held: [sampleHeldOrder({ connectionId: ID, reason: 'key_rejected' })],
        connection: sampleConnection({
          id: ID,
          mode: 'auto',
          status: 'paused',
          pauseReason: 'key_rejected',
          account: sampleConnectionAccount({ isUsable: false }),
        }),
      });
      await waitForLoaded();

      const send = screen.getByRole('button', SEND);
      expect(send).toHaveAttribute('aria-disabled', 'true');
      expect(send).toHaveAccessibleDescription(/להחליף את המפתח ולהפעיל את הבוט/);
      expect(screen.getByRole('button', DISMISS)).not.toHaveAttribute('aria-disabled');
    });

    it('tells only to turn the bot on once the key is replaced: the general words, since nothing is left to replace', async () => {
      renderBot({
        held: [sampleHeldOrder({ connectionId: ID, reason: 'key_rejected' })],
        connection: sampleConnection({
          id: ID,
          mode: 'auto',
          status: 'paused',
          pauseReason: 'key_rejected',
          account: sampleConnectionAccount({ isUsable: true }),
        }),
      });
      await waitForLoaded();

      const send = screen.getByRole('button', SEND);
      expect(send).toHaveAttribute('aria-disabled', 'true');
      expect(send).toHaveAccessibleDescription(/הבוט לא פעיל כרגע/);
      expect(send).not.toHaveAccessibleDescription(/להחליף את המפתח/);
    });

    it('opens sending for the order of a refused key once the bot is on again', async () => {
      renderBot({
        held: [sampleHeldOrder({ connectionId: ID, reason: 'key_rejected' })],
      });
      await waitForLoaded();

      expect(screen.getByRole('button', SEND)).not.toHaveAttribute('aria-disabled');
    });

    it('does not tell an order held for the exchange to replace a key, whatever the bot is', async () => {
      renderBot({
        held: [sampleHeldOrder({ connectionId: ID, reason: 'too_old' })],
        connection: sampleConnection({
          id: ID,
          mode: 'auto',
          status: 'paused',
          account: sampleConnectionAccount({ isUsable: false }),
        }),
      });
      await waitForLoaded();

      expect(screen.getByRole('button', SEND)).not.toHaveAccessibleDescription(/להחליף את המפתח/);
    });

    it.each([
      ['down', /תקלה בקשר עם הבורסה.*אי אפשר לשלוח/s],
      ['recovering', /הקשר עם הבורסה חוזר.*אי אפשר לשלוח/s],
    ] as const)(
      'closes sending while the exchange of this bot is %s, with the reason on the button, and gives up stays open',
      async (state, reason) => {
        const { heldOrdersClient } = renderBot({
          outages: [sampleOutage({ state, connectionIds: [ID] })],
        });
        await waitForLoaded();

        const send = screen.getByRole('button', SEND);
        expect(send).toHaveAttribute('aria-disabled', 'true');
        expect(send).toHaveAccessibleDescription(reason);
        // While the connection comes back, nothing says the exchange is still not answering.
        if (state === 'recovering') expect(send).not.toHaveAccessibleDescription(/תקלה/);
        await userEvent.click(send);
        expect(heldOrdersClient.resume).not.toHaveBeenCalled();
        expect(screen.getByRole('button', DISMISS)).not.toHaveAttribute('aria-disabled');
      },
    );

    it('closes the approval of a proposal for the same reason, since the API refuses it too', async () => {
      const { proposalsClient } = renderBot({
        connection: sampleConnection({ id: ID, mode: 'manual' }),
        held: [],
        waiting: [sampleProposal({ connectionId: ID })],
        outages: [sampleOutage({ connectionIds: [ID] })],
      });
      await waitForLoaded();

      const approve = screen.getByRole('button', APPROVE);
      expect(approve).toHaveAttribute('aria-disabled', 'true');
      expect(approve).toHaveAccessibleDescription(/תקלה בקשר עם הבורסה.*אי אפשר לאשר/s);
      await userEvent.click(approve);
      expect(proposalsClient.approve).not.toHaveBeenCalled();
    });

    it('does not close anything for an outage that touches only another bot', async () => {
      renderBot({ outages: [sampleOutage({ connectionIds: ['another-bot'] })] });
      await waitForLoaded();

      expect(screen.getByRole('button', SEND)).not.toHaveAttribute('aria-disabled');
    });

    it('shows the page as usual when the exchange status cannot be read', async () => {
      const botsClient = createFakeBotsClient();
      botsClient.getConnection.mockResolvedValue(sampleConnection({ id: ID, mode: 'auto' }));
      const heldOrdersClient = createFakeHeldOrdersClient();
      heldOrdersClient.list.mockResolvedValue([sampleHeldOrder({ connectionId: ID })]);
      const exchangeStatusClient = createFakeExchangeStatusClient();
      exchangeStatusClient.outages.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
      renderApp(
        <Routes>
          <Route path="/bots/:id" element={<BotPage />} />
        </Routes>,
        { route: `/bots/${ID}`, botsClient, heldOrdersClient, exchangeStatusClient },
      );
      await waitForLoaded();

      expect(screen.getByRole('button', SEND)).not.toHaveAttribute('aria-disabled');
    });
  });
});
