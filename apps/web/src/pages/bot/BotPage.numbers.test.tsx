import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { NetworkError } from '../../api/http.js';
import { BALANCE_NOT_READ_WHILE_OFF } from '../../lib/bot-numbers/numbersWords.js';
import { createFakeBotNumbersClient, sampleBotNumbers } from '../../test/fakeBotNumbersClient.js';
import { createFakeBotsClient, sampleConnection } from '../../test/fakeBotsClient.js';
import { createFakeProposalsClient, sampleProposal } from '../../test/fakeProposalsClient.js';
import { waitForLoaded } from '../../test/loading.js';
import { renderApp } from '../../test/render.js';
import { BotPage } from './BotPage.js';

const ID = 'conn-1';

const renderBot = async ({
  status = 'active',
  numbersError,
  waiting = [],
}: {
  status?: 'active' | 'paused';
  /** The numbers cannot be read. */
  numbersError?: unknown;
  waiting?: ReturnType<typeof sampleProposal>[];
} = {}) => {
  const botsClient = createFakeBotsClient();
  botsClient.getConnection.mockResolvedValue(sampleConnection({ id: ID, mode: 'manual', status }));
  const proposalsClient = createFakeProposalsClient();
  proposalsClient.listWaiting.mockResolvedValue(waiting);
  const botNumbersClient = createFakeBotNumbersClient();
  if (numbersError === undefined) botNumbersClient.forBot.mockResolvedValue(sampleBotNumbers());
  else botNumbersClient.forBot.mockRejectedValue(numbersError);
  renderApp(
    <Routes>
      <Route path="/bots/:id" element={<BotPage />} />
      <Route path="*" element={<p>not found page</p>} />
    </Routes>,
    { route: `/bots/${ID}`, botsClient, proposalsClient, botNumbersClient },
  );
  await waitForLoaded();
  return { botNumbersClient };
};

describe('BotPage - the numbers of the bot', () => {
  it('asks for the numbers of THIS bot, and shows them under the decision and the proposal', async () => {
    const { botNumbersClient } = await renderBot({ waiting: [sampleProposal()] });

    await screen.findByRole('list', { name: 'יתרה, תוצאה סגורה, עסקאות ופוזיציה פתוחה' });
    expect(botNumbersClient.forBot).toHaveBeenCalledWith(ID);
    const approve = screen.getByRole('button', { name: 'אישור הפקודה' });
    const numbers = screen.getByRole('heading', { level: 2, name: 'המספרים של הבוט' });
    // The proposal that waits comes first: the numbers never push a decision down the page.
    expect(
      approve.compareDocumentPosition(numbers) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('a decision that waits is on the page whether or not the numbers can be read - and the page still has one filled button', async () => {
    await renderBot({ waiting: [sampleProposal()], numbersError: new NetworkError() });

    expect(screen.getByRole('button', { name: 'אישור הפקודה' })).toBeVisible();
    const section = screen
      .getByRole('heading', { level: 2, name: 'המספרים של הבוט' })
      .closest('section') as HTMLElement;
    expect(within(section).getByRole('alert')).toBeVisible();
    const filled = [...document.querySelectorAll<HTMLElement>('main button, main a')].filter(
      (element) => /\bbg-(cta|danger)\b/.test(element.className),
    );
    expect(filled).toHaveLength(1);
  });

  it('tells the balance that the bot is off, so it can say the number is not refreshed', async () => {
    await renderBot({ status: 'paused' });

    await screen.findByRole('list', { name: 'יתרה, תוצאה סגורה, עסקאות ופוזיציה פתוחה' });
    expect(screen.getByText(BALANCE_NOT_READ_WHILE_OFF)).toBeVisible();
  });

  it('never shows the numbers of one bot under another: a new bot starts from loading', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.getConnection.mockImplementation((id: string) =>
      Promise.resolve(sampleConnection({ id, mode: 'manual', status: 'active' })),
    );
    const botNumbersClient = createFakeBotNumbersClient();
    botNumbersClient.forBot.mockImplementation((id: string) =>
      id === 'conn-1'
        ? Promise.resolve(sampleBotNumbers({ ordersLeftOut: 7 }))
        : new Promise(() => undefined),
    );
    renderApp(
      <>
        <Link to="/bots/conn-2">the next bot</Link>
        <Routes>
          <Route path="/bots/:id" element={<BotPage />} />
        </Routes>
      </>,
      {
        route: '/bots/conn-1',
        botsClient,
        proposalsClient: createFakeProposalsClient(),
        botNumbersClient,
      },
    );
    await waitForLoaded();
    await screen.findByText(/7 הוראות מאושרות לא נכללו/);

    await userEvent.setup().click(screen.getByRole('link', { name: 'the next bot' }));

    expect(botNumbersClient.forBot).toHaveBeenCalledWith('conn-2');
    expect(screen.queryByText(/7 הוראות מאושרות לא נכללו/)).not.toBeInTheDocument();
  });
});
