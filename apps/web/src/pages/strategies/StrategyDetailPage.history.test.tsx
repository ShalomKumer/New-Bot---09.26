import { act, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { StrategySignalsPage } from '@app/shared';
import { NetworkError } from '../../api/http.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import {
  createFakeBotsClient,
  sampleCatalogBot,
  sampleConnection,
} from '../../test/fakeBotsClient.js';
import {
  createFakeStrategySignalsClient,
  sampleSignalRow,
  sampleSignalsPage,
  sampleSignalsSummary,
} from '../../test/fakeStrategySignalsClient.js';
import { renderApp } from '../../test/render.js';
import { ALREADY_RUNNING, START_TRADING } from '../../trading/content.js';
import { HISTORY_HEADING } from '../../lib/strategy-history/historyWords.js';
import { StrategyDetailPage } from './StrategyDetailPage.js';

const renderPage = ({
  botsClient = createFakeBotsClient(),
  strategySignalsClient = createFakeStrategySignalsClient(),
  client,
}: {
  botsClient?: ReturnType<typeof createFakeBotsClient>;
  strategySignalsClient?: ReturnType<typeof createFakeStrategySignalsClient>;
  client?: ReturnType<typeof createFakeAuthClient>;
} = {}) => {
  renderApp(
    <Routes>
      <Route path="/strategies/:id" element={<StrategyDetailPage />} />
    </Routes>,
    {
      route: '/strategies/bot-1',
      botsClient,
      strategySignalsClient,
      ...(client === undefined ? {} : { client }),
    },
  );
  return { botsClient, strategySignalsClient };
};

/** The filled controls of the page: the design allows one, and it is the way to start (docs/design/trading.md). */
const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    element.className.split(' ').some((name) => name === 'bg-cta' || name === 'bg-danger'),
  );

const historyHeading = () => screen.findByRole('heading', { level: 2, name: HISTORY_HEADING });

const aPage = (): StrategySignalsPage =>
  sampleSignalsPage({
    signals: [sampleSignalRow({ action: 'sell' }), sampleSignalRow()],
    summary: sampleSignalsSummary({
      total: 2,
      buys: 1,
      sells: 1,
      lastAt: '2026-11-30T21:59:00.000Z',
    }),
  });

describe("StrategyDetailPage - a strategy's history of signals (docs/design/data-pages.md, rule 26)", () => {
  it('stands below the risk and the orange button, never between them', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));
    const strategySignalsClient = createFakeStrategySignalsClient();
    strategySignalsClient.forStrategy.mockResolvedValue(aPage());
    renderPage({ botsClient, strategySignalsClient });

    const history = await historyHeading();
    const button = await screen.findByRole('link', { name: START_TRADING });
    const risk = screen.getByText(/אתם עלולים להפסיד/);

    // `compareDocumentPosition`: 4 = the other node FOLLOWS this one.
    expect(risk.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button.compareDocumentPosition(history) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(strategySignalsClient.forStrategy).toHaveBeenCalledWith('bot-1', undefined);
  });

  it('keeps the button the one filled control of the page and puts no character on it, whatever the history holds', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1' }));
    const strategySignalsClient = createFakeStrategySignalsClient();
    strategySignalsClient.forStrategy.mockResolvedValue({ ...aPage(), nextCursor: 'c-1' });
    renderPage({ botsClient, strategySignalsClient });

    await historyHeading();
    const button = await screen.findByRole('link', { name: START_TRADING });

    expect(filledOnes()).toEqual([button]);
    expect(document.querySelector('[data-or="peek"]')).toBeNull();
    // The page's own sentence about all of the balance says 100%: it is the history that has no percent.
    const section = screen.getByRole('region', { name: HISTORY_HEADING });
    expect(section.textContent).not.toContain('%');
  });

  it("does not hide the strategy's page when the history cannot be read", async () => {
    const botsClient = createFakeBotsClient();
    botsClient.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D' }));
    const strategySignalsClient = createFakeStrategySignalsClient();
    strategySignalsClient.forStrategy.mockRejectedValue(new NetworkError());
    renderPage({ botsClient, strategySignalsClient });

    expect(await screen.findByRole('link', { name: START_TRADING })).toBeVisible();
    expect(await historyHeading()).toBeVisible();
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(document.querySelector('[data-or="peek"]')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'BTC 1D' })).toBeVisible();
  });

  it("shows the operator the history of a strategy that is switched off, from the operator's route and above the management panel", async () => {
    const auth = createFakeAuthClient();
    auth.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    const botsClient = createFakeBotsClient();
    botsClient.admin.getBot.mockResolvedValue({
      ...sampleCatalogBot({ id: 'bot-1', name: 'BTC 1D', status: 'paused' }),
      key: 'btc-1d',
      createdBy: 'u1',
      stats: { totalSignals: 2 },
      updatedAt: '2026-10-01T00:00:00.000Z',
    });
    const strategySignalsClient = createFakeStrategySignalsClient();
    strategySignalsClient.forStrategyAsOperator.mockResolvedValue(aPage());
    renderPage({ botsClient, strategySignalsClient, client: auth });

    const history = await historyHeading();
    const panel = await screen.findByRole('heading', { name: 'ניהול' });

    expect(screen.queryByRole('link', { name: START_TRADING })).not.toBeInTheDocument();
    expect(history.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(strategySignalsClient.forStrategyAsOperator).toHaveBeenCalledWith('bot-1', undefined);
    expect(strategySignalsClient.forStrategy).not.toHaveBeenCalled();
  });

  it('asks nothing of the history for a strategy that is not found', async () => {
    const botsClient = createFakeBotsClient();
    const { ApiError } = await import('../../api/http.js');
    botsClient.getBot.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'));
    const strategySignalsClient = createFakeStrategySignalsClient();
    renderApp(
      <Routes>
        <Route path="/strategies/:id" element={<StrategyDetailPage />} />
        <Route path="*" element={<p>not found page</p>} />
      </Routes>,
      { route: '/strategies/bot-1', botsClient, strategySignalsClient },
    );

    await waitFor(() => expect(botsClient.getBot).toHaveBeenCalled());

    expect(strategySignalsClient.forStrategy).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: HISTORY_HEADING })).not.toBeInTheDocument();
  });
});

describe('StrategyDetailPage - a strategy the person already runs', () => {
  it('shows a note and the way to their bot instead of the button, and still shows the history', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1' }));
    botsClient.listConnections.mockResolvedValue([
      sampleConnection({ id: 'conn-7', botId: 'bot-1' }),
      sampleConnection({ id: 'conn-8', botId: 'bot-2' }),
    ]);
    renderPage({ botsClient });

    expect(await screen.findByText(new RegExp(ALREADY_RUNNING))).toBeVisible();
    expect(screen.getByRole('link', { name: 'לדף הבוט' })).toHaveAttribute('href', '/bots/conn-7');
    expect(screen.queryByRole('link', { name: START_TRADING })).not.toBeInTheDocument();
    expect(await historyHeading()).toBeVisible();
  });

  it('draws neither the button nor the note while the bots are being read, so the button never turns into the note', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1' }));
    let answer!: (value: Awaited<ReturnType<typeof botsClient.listConnections>>) => void;
    botsClient.listConnections.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderPage({ botsClient });

    await historyHeading();
    expect(screen.queryByRole('link', { name: START_TRADING })).not.toBeInTheDocument();
    expect(screen.queryByText(new RegExp(ALREADY_RUNNING))).not.toBeInTheDocument();

    await act(async () => {
      answer([sampleConnection({ id: 'conn-7', botId: 'bot-1' })]);
    });
    expect(await screen.findByText(new RegExp(ALREADY_RUNNING))).toBeVisible();
    expect(screen.queryByRole('link', { name: START_TRADING })).not.toBeInTheDocument();
  });

  it('keeps the button when the bots cannot be read: the start path refuses a second bot itself', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1' }));
    botsClient.listConnections.mockRejectedValue(new NetworkError());
    renderPage({ botsClient });

    expect(await screen.findByRole('link', { name: START_TRADING })).toHaveAttribute(
      'href',
      '/strategies/bot-1/start',
    );
    expect(screen.queryByText(new RegExp(ALREADY_RUNNING))).not.toBeInTheDocument();
  });

  it('shows the button to a person whose bots are on other strategies', async () => {
    const botsClient = createFakeBotsClient();
    botsClient.getBot.mockResolvedValue(sampleCatalogBot({ id: 'bot-1' }));
    botsClient.listConnections.mockResolvedValue([
      sampleConnection({ id: 'conn-8', botId: 'bot-2' }),
    ]);
    renderPage({ botsClient });

    expect(await screen.findByRole('link', { name: START_TRADING })).toBeVisible();
  });
});
