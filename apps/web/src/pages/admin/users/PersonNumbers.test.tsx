import { useState } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BotNumbersEntry, PersonNumbers as PersonNumbersAnswer } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../../api/http.js';
import { ADMIN_USER_NOT_FOUND_MESSAGE, NETWORK_ERROR_MESSAGE } from '../../../api/messages.js';
import * as words from '../../../lib/bot-numbers/numbersWords.js';
import * as operator from '../../../lib/bot-numbers/operatorWords.js';
import { sampleAdminBot } from '../../../test/fakeAdminUsersClient.js';
import {
  createFakeAdminBotNumbersClient,
  sampleBotNumbers,
  sampleCounts,
  sampleNetworkTotals,
  samplePersonNumbers,
} from '../../../test/fakeBotNumbersClient.js';
import { renderApp } from '../../../test/render.js';
import { PersonNumbers } from './PersonNumbers.js';

const USER = '507f1f77bcf86cd799439011';
const OTHER_USER = '507f1f77bcf86cd799439022';
const READ_AT = '2026-12-05T10:00:00.000Z';

const BTC = sampleAdminBot({ id: 'conn-btc', strategyName: 'BTC 1D', accountLabel: 'חשבון BTC' });
const ETH = sampleAdminBot({
  id: 'conn-eth',
  strategyName: 'ETH 4H',
  accountLabel: 'חשבון ETH',
  status: 'paused',
});

const entry = (connectionId: string, numbers = sampleBotNumbers()): BotNumbersEntry => ({
  connectionId,
  numbers,
});

const traded = sampleBotNumbers({
  balance: { asset: 'USDT', free: '1234.5', readAt: READ_AT, lastReadFailed: false },
  trades: sampleCounts({ confirmedBuys: 2, confirmedSells: 1 }),
  results: [{ quoteAsset: 'USDT', closedResult: '12.3', closedSells: 1 }],
});

const renderNumbers = ({
  answer = samplePersonNumbers({ bots: [entry(BTC.id, traded)] }),
  error,
  bots = [BTC, ETH],
}: {
  answer?: PersonNumbersAnswer;
  error?: unknown;
  bots?: Parameters<typeof PersonNumbers>[0]['bots'];
} = {}) => {
  const adminBotNumbersClient = createFakeAdminBotNumbersClient();
  if (error === undefined) adminBotNumbersClient.ofPerson.mockResolvedValue(answer);
  else adminBotNumbersClient.ofPerson.mockRejectedValue(error);
  renderApp(<PersonNumbers userId={USER} bots={bots} />, { adminBotNumbersClient });
  return { adminBotNumbersClient };
};

const showButton = () => screen.getByRole('button', { name: operator.OPERATOR_NUMBERS_SHOW });
const region = () => screen.findByRole('region', { name: operator.OPERATOR_NUMBERS_REGION });

describe('PersonNumbers - the operator’s window on the numbers of a person’s bots', () => {
  describe('before the press', () => {
    it('asks for nothing: every look is recorded, so nothing looks on its own', async () => {
      const { adminBotNumbersClient } = renderNumbers();

      expect(
        screen.getByRole('heading', { level: 2, name: operator.OPERATOR_NUMBERS_TITLE }),
      ).toBeVisible();
      expect(screen.getByText(operator.OPERATOR_NUMBERS_NOTE)).toBeVisible();
      expect(showButton()).toBeVisible();
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(adminBotNumbersClient.ofPerson).not.toHaveBeenCalled();
      expect(
        screen.queryByRole('region', { name: operator.OPERATOR_NUMBERS_REGION }),
      ).not.toBeInTheDocument();
    });
  });

  describe('after the press', () => {
    it('asks once, for this person, and shows the bot by its strategy and account, with the cards the person sees', async () => {
      const user = userEvent.setup();
      const { adminBotNumbersClient } = renderNumbers();

      await user.click(showButton());

      const numbers = await region();
      expect(adminBotNumbersClient.ofPerson).toHaveBeenCalledTimes(1);
      expect(adminBotNumbersClient.ofPerson).toHaveBeenCalledWith(USER);
      const bot = within(numbers).getByRole('region', { name: 'BTC 1D · חשבון BTC' });
      const list = within(bot).getByRole('list', {
        name: operator.operatorBotListLabel('BTC 1D · חשבון BTC'),
      });
      expect(within(list).getAllByRole('listitem')).toHaveLength(4);
      expect(within(bot).getByText('1,234.50 USDT')).toBeVisible();
      expect(within(bot).getByText('+12.30 USDT')).toBeVisible();
      expect(bot).toHaveTextContent(words.NETWORK_WORDS.testnet);
      expect(numbers).toHaveTextContent(operator.OPERATOR_NUMBERS_AS_OF);
    });

    it('keeps the focus on the button, which stays, and says to a screen reader that the numbers came', async () => {
      const user = userEvent.setup();
      renderNumbers();

      await user.click(showButton());
      await region();

      const button = screen.getByRole('button', { name: operator.OPERATOR_NUMBERS_RELOAD });
      expect(button).toHaveFocus();
      expect(screen.getByRole('status')).toHaveTextContent(operator.OPERATOR_NUMBERS_LOADED);
    });

    it('swallows a second press while the answer is on its way: one look, one record', async () => {
      const user = userEvent.setup();
      const adminBotNumbersClient = createFakeAdminBotNumbersClient();
      adminBotNumbersClient.ofPerson.mockReturnValue(new Promise(() => undefined));
      renderApp(<PersonNumbers userId={USER} bots={[BTC]} />, { adminBotNumbersClient });

      await user.click(showButton());
      await user.click(screen.getByRole('button', { name: operator.OPERATOR_NUMBERS_SHOW }));

      expect(adminBotNumbersClient.ofPerson).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: operator.OPERATOR_NUMBERS_SHOW })).toHaveAttribute(
        'aria-busy',
        'true',
      );
    });

    it('asks again, and records another look, when the button is pressed again', async () => {
      const user = userEvent.setup();
      const { adminBotNumbersClient } = renderNumbers();

      await user.click(showButton());
      await region();
      await user.click(screen.getByRole('button', { name: operator.OPERATOR_NUMBERS_RELOAD }));

      await waitFor(() => expect(adminBotNumbersClient.ofPerson).toHaveBeenCalledTimes(2));
    });

    it('says a person with no bots has no numbers, in words', async () => {
      const user = userEvent.setup();
      renderNumbers({ answer: samplePersonNumbers() });

      await user.click(showButton());

      expect(await screen.findByText(operator.OPERATOR_NUMBERS_NO_BOTS)).toBeVisible();
    });

    it('tells a bot that is off, as the person is told, that its balance is not refreshed', async () => {
      const user = userEvent.setup();
      renderNumbers({
        answer: samplePersonNumbers({ bots: [entry(ETH.id, traded)] }),
      });

      await user.click(showButton());

      const bot = within(await region()).getByRole('region', { name: 'ETH 4H · חשבון ETH' });
      expect(bot).toHaveTextContent(words.BALANCE_NOT_REFRESHED);
    });

    it('names a bot that is not among the listed ones by the end of its id, and never by a guess', async () => {
      const user = userEvent.setup();
      renderNumbers({
        answer: samplePersonNumbers({ bots: [entry('aaaaaaaaaaaaaaaaaaaa123456')] }),
        bots: [BTC],
      });

      await user.click(showButton());

      const bot = within(await region()).getByRole('region', {
        name: `${operator.OPERATOR_BOT_NOT_LISTED} · 123456`,
      });
      expect(bot).toBeVisible();
    });
  });

  describe('the totals by network', () => {
    it('are shown above the bots when there is more than one, and are the same block the home shows', async () => {
      const user = userEvent.setup();
      renderNumbers({
        answer: samplePersonNumbers({
          bots: [entry(BTC.id, traded), entry(ETH.id)],
          totals: {
            networks: [
              sampleNetworkTotals({
                bots: 2,
                botsWithoutBalance: 1,
                balances: [{ asset: 'USDT', free: '1234.5', bots: 1, oldestReadAt: READ_AT }],
              }),
            ],
          },
        }),
      });

      await user.click(showButton());

      const numbers = await region();
      expect(within(numbers).getByText(operator.OPERATOR_TOTALS_NOTE)).toBeVisible();
      const totals = within(numbers).getByRole('region', {
        name: words.networkHeading('testnet', 2),
      });
      expect(within(totals).getByText(words.balancesPartialNote(1))).toBeVisible();
      const [first] = within(numbers).getAllByRole('region');
      expect(first).toBe(totals);
    });

    it('are left out for one bot, which they would only repeat', async () => {
      const user = userEvent.setup();
      renderNumbers({
        answer: samplePersonNumbers({
          bots: [entry(BTC.id, traded)],
          totals: { networks: [sampleNetworkTotals()] },
        }),
      });

      await user.click(showButton());

      await region();
      expect(screen.queryByText(operator.OPERATOR_TOTALS_NOTE)).not.toBeInTheDocument();
      expect(
        screen.queryByRole('region', { name: words.networkHeading('testnet', 1) }),
      ).not.toBeInTheDocument();
    });
  });

  describe('an order of unknown outcome', () => {
    it('has a notice in each bot that has one, with an id of its own, and the cards point at their own', async () => {
      const user = userEvent.setup();
      const unsure = sampleBotNumbers({
        trades: sampleCounts({ confirmedBuys: 1, unconfirmed: 1 }),
      });
      renderNumbers({
        answer: samplePersonNumbers({ bots: [entry(BTC.id, unsure), entry(ETH.id, unsure)] }),
      });

      await user.click(showButton());

      const numbers = await region();
      const ids = within(numbers)
        .getAllByText(/שלחנו לבורסה הוראה אחת/)
        .map((notice) => notice.closest('[id]')?.id);
      expect(new Set(ids).size).toBe(2);
      const btc = within(numbers).getByRole('region', { name: 'BTC 1D · חשבון BTC' });
      const result = within(btc).getByText(words.RESULT_LABEL).closest('li');
      expect(result).toHaveAttribute('aria-describedby', 'operator-numbers-unconfirmed-conn-btc');
    });
  });

  describe('when the numbers cannot be shown', () => {
    it('says why in words chosen by the code, and offers the same button again', async () => {
      const user = userEvent.setup();
      const { adminBotNumbersClient } = renderNumbers({
        error: new ApiError(403, 'TWO_FACTOR_REQUIRED', 'server words'),
      });

      await user.click(showButton());

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'כדי להשתמש בפעולות ניהול יש להפעיל אימות דו-שלבי בחשבון',
      );
      expect(screen.queryByText('server words')).not.toBeInTheDocument();
      adminBotNumbersClient.ofPerson.mockResolvedValue(samplePersonNumbers());
      await user.click(screen.getByRole('button', { name: operator.OPERATOR_NUMBERS_RELOAD }));
      expect(await screen.findByText(operator.OPERATOR_NUMBERS_NO_BOTS)).toBeVisible();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('says the connection is down when it is', async () => {
      const user = userEvent.setup();
      renderNumbers({ error: new NetworkError() });

      await user.click(showButton());

      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    });

    it('says the person is gone when the API says so', async () => {
      const user = userEvent.setup();
      renderNumbers({ error: new ApiError(404, 'NOT_FOUND', 'no such user') });

      await user.click(showButton());

      expect(await screen.findByRole('alert')).toHaveTextContent(ADMIN_USER_NOT_FOUND_MESSAGE);
    });

    it('never shows the text of the server’s error', async () => {
      const user = userEvent.setup();
      renderNumbers({ error: new ApiError(500, 'INTERNAL_ERROR', 'MongoServerError: secret') });

      await user.click(showButton());

      await screen.findByRole('alert');
      expect(screen.queryByText(/MongoServerError|secret/)).not.toBeInTheDocument();
    });
  });

  describe('another person', () => {
    it('is never shown the numbers that were loaded for the one before', async () => {
      const user = userEvent.setup();
      const adminBotNumbersClient = createFakeAdminBotNumbersClient();
      adminBotNumbersClient.ofPerson.mockResolvedValue(
        samplePersonNumbers({ bots: [entry(BTC.id, traded)] }),
      );
      const Harness = () => {
        const [id, setId] = useState(USER);
        return (
          <>
            <button type="button" onClick={() => setId(OTHER_USER)}>
              the next person
            </button>
            <PersonNumbers userId={id} bots={[BTC]} />
          </>
        );
      };
      renderApp(<Harness />, { adminBotNumbersClient });

      await user.click(showButton());
      await region();
      await user.click(screen.getByRole('button', { name: 'the next person' }));

      expect(
        screen.queryByRole('region', { name: operator.OPERATOR_NUMBERS_REGION }),
      ).not.toBeInTheDocument();
      expect(showButton()).toBeVisible();
      expect(adminBotNumbersClient.ofPerson).toHaveBeenCalledTimes(1);
    });
  });

  describe('the words', () => {
    it('print no percent and never say "deposited", and the numbers are as of the press, not live', async () => {
      const user = userEvent.setup();
      const { adminBotNumbersClient } = renderNumbers({
        answer: samplePersonNumbers({
          bots: [entry(BTC.id, traded), entry(ETH.id)],
          totals: { networks: [sampleNetworkTotals({ bots: 2 })] },
        }),
      });

      await user.click(showButton());

      const numbers = await region();
      expect(adminBotNumbersClient.ofPerson).toHaveBeenCalled();
      expect(numbers.textContent).not.toContain('%');
      expect(numbers.textContent).not.toMatch(/הפקד|אחוז/);
      for (const sentence of Object.values(operator).flatMap((value) =>
        typeof value === 'string' ? [value] : [],
      )) {
        expect(sentence).not.toContain('%');
        expect(sentence).not.toMatch(/הפקד|אחוז/);
      }
    });
  });
});
