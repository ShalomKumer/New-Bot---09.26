import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Connection } from '../../api/botsClient.js';
import type { ExchangeOutageView, OutageOrderView } from '../../api/exchangeStatusClient.js';
import { createFakeBotsClient, sampleConnection } from '../../test/fakeBotsClient.js';
import {
  createFakeExchangeStatusClient,
  sampleOutage,
} from '../../test/fakeExchangeStatusClient.js';
import { waitForLoaded } from '../../test/loading.js';
import { renderApp } from '../../test/render.js';
import { BotPage } from './BotPage.js';

// What the bot's page says while its exchange is not working (docs/engine.md, ADR-7): since when, what waits, and what happens when the
// connection comes back, by how the bot trades. It never says an order that may have been sent was not, and promises no interval.

const ID = 'conn-1';

const orderOf = (overrides: Partial<OutageOrderView> = {}): OutageOrderView => ({
  connectionId: ID,
  side: 'buy',
  symbol: 'BTCUSDT',
  signalReceivedAt: '2026-11-26T09:00:00.000Z',
  delivery: 'not_sent',
  ...overrides,
});

const renderBot = async ({
  connection = sampleConnection({ id: ID, mode: 'auto' }),
  outages = [sampleOutage({ connectionIds: [ID] })],
}: {
  connection?: Connection;
  outages?: ExchangeOutageView[];
} = {}) => {
  const botsClient = createFakeBotsClient();
  botsClient.getConnection.mockResolvedValue(connection);
  const exchangeStatusClient = createFakeExchangeStatusClient();
  exchangeStatusClient.outages.mockResolvedValue(outages);
  renderApp(
    <Routes>
      <Route path="/bots/:id" element={<BotPage />} />
    </Routes>,
    { route: `/bots/${ID}`, botsClient, exchangeStatusClient },
  );
  await waitForLoaded();
};

const pageText = () => document.querySelector('main')?.textContent ?? '';

describe('BotPage - an exchange that is not working', () => {
  it('says since when, that it keeps checking, and prints the moment instead of counting down', async () => {
    await renderBot();

    expect(pageText()).toContain('יש תקלה בקשר עם Binance מאז');
    expect(pageText()).toContain('אנחנו ממשיכים לבדוק את הקשר באופן אוטומטי.');
    expect(
      [...document.querySelectorAll('main time')].map((time) => time.getAttribute('datetime')),
    ).toContain('2026-11-26T10:00:00.000Z');
    // No interval is promised: the exchange may ask to be left alone for longer.
    expect(pageText()).not.toMatch(/כל דקה|כל חמש דקות/);
  });

  it('lists this bot’s orders that wait: one not sent, and one sent with no answer - never called unsent', async () => {
    await renderBot({
      outages: [
        sampleOutage({
          connectionIds: [ID, 'other'],
          orders: [
            orderOf(),
            orderOf({
              side: 'sell',
              delivery: 'unknown',
              signalReceivedAt: '2026-11-26T09:30:00.000Z',
            }),
            orderOf({ connectionId: 'other', symbol: 'ETHUSDT' }),
          ],
        }),
      ],
    });

    const items = screen
      .getAllByRole('listitem')
      .map((item) => item.textContent ?? '')
      .filter((text) => text.includes('מהתראה של'));
    expect(items).toHaveLength(2);
    expect(items[0]).toMatch(/^קנייה BTCUSDT מהתראה של .*: לא נשלחה$/);
    expect(items[1]).toMatch(
      /^מכירה BTCUSDT מהתראה של .*: נשלחה, ועוד לא ידוע אם הבורסה קיבלה אותה$/,
    );
    // Another bot's order is not on this page, and nothing says that nothing was sent.
    expect(pageText()).not.toContain('ETHUSDT');
    expect(pageText()).not.toContain('לא נשלח דבר');
  });

  it('tells an automatic bot that an order may run by itself within 24 hours of its alert, and what cancels it', async () => {
    await renderBot();

    expect(pageText()).toContain('פקודה שעוד לא עברו 24 שעות מההתראה שלה עשויה להישלח לבדה');
    expect(pageText()).toContain('התראה הפוכה שתגיע בינתיים תבטל פקודה שעוד לא נשלחה.');
  });

  it('tells a manual bot that what it approved waits for it again, and that approving is closed meanwhile', async () => {
    await renderBot({ connection: sampleConnection({ id: ID, mode: 'manual' }) });

    expect(pageText()).toContain(
      'פקודה שאישרתם ולא נשלחה תחכה שוב להחלטה שלכם. בינתיים אי אפשר לאשר הצעות.',
    );
    expect(pageText()).not.toContain('עשויה להישלח לבדה');
  });

  it('promises nothing about the return to a bot that does not run', async () => {
    await renderBot({ connection: sampleConnection({ id: ID, mode: 'auto', status: 'paused' }) });

    expect(pageText()).toContain('יש תקלה בקשר עם Binance');
    expect(pageText()).not.toContain('כשהקשר יחזור');
  });

  it('says only that the connection is back and what happens now, while the waiting orders are dealt with', async () => {
    await renderBot({ outages: [sampleOutage({ state: 'recovering', connectionIds: [ID] })] });

    expect(pageText()).toContain('הקשר עם Binance חוזר, ואנחנו מטפלים עכשיו בפקודות שחיכו.');
    expect(pageText()).not.toContain('יש תקלה בקשר');
    expect(pageText()).not.toContain('ממשיכים לבדוק');
  });

  it('says nothing while every exchange of the bot works', async () => {
    await renderBot({ outages: [] });

    expect(pageText()).not.toMatch(/תקלה בקשר|הקשר עם/);
  });

  it('says nothing of an outage that touches only another bot', async () => {
    await renderBot({ outages: [sampleOutage({ connectionIds: ['another-bot'] })] });

    expect(pageText()).not.toMatch(/תקלה בקשר|הקשר עם/);
  });
});
