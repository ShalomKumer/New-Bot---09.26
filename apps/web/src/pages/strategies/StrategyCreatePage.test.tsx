import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http.js';
import { createFakeBotsClient, sampleAdminBot } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { StrategyCreatePage } from './StrategyCreatePage.js';

const renderPage = (botsClient = createFakeBotsClient()) => {
  renderApp(
    <Routes>
      <Route path="/strategies/new" element={<StrategyCreatePage />} />
      <Route path="/strategies/:id" element={<p>strategy page</p>} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { route: '/strategies/new', botsClient },
  );
  return botsClient;
};

const fields = () => ({
  key: screen.getByLabelText('מזהה (key)'),
  name: screen.getByLabelText('שם'),
  symbol: screen.getByLabelText('סימבול'),
  timeframe: screen.getByLabelText('טווח זמן'),
  submit: screen.getByRole('button', { name: 'יצירת אסטרטגיה' }),
});

const fillValidForm = async () => {
  const f = fields();
  await userEvent.type(f.key, 'btc-1d-strategy-1');
  await userEvent.type(f.name, 'BTC 1D · Strategy 1');
  await userEvent.type(f.symbol, 'BTCUSDT');
  await userEvent.type(f.timeframe, '1D');
  return f;
};

describe('AdminBotCreatePage', () => {
  it('takes the full description as several lines, and sends them as typed', async () => {
    const client = createFakeBotsClient();
    client.admin.createBot.mockResolvedValue({
      bot: sampleAdminBot({ id: 'bot-1' }),
      webhookSecret: 's3cr3t',
    });
    renderPage(client);
    const f = await fillValidForm();

    const description = screen.getByLabelText('תיאור מלא');
    expect(description.tagName).toBe('TEXTAREA');
    await userEvent.type(description, 'שורה ראשונה{Enter}שורה שנייה');
    await userEvent.click(f.submit);

    await screen.findByText('s3cr3t');
    expect(client.admin.createBot).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'שורה ראשונה\nשורה שנייה' }),
    );
  });

  it('does not create the strategy twice when Enter is pressed in a field while the first is in flight', async () => {
    const client = createFakeBotsClient();
    client.admin.createBot.mockReturnValue(new Promise(() => undefined));
    renderPage(client);
    const f = await fillValidForm();

    await userEvent.click(f.submit);
    await userEvent.type(f.timeframe, '{Enter}{Enter}');

    expect(client.admin.createBot).toHaveBeenCalledTimes(1);
  });

  it('moves focus to the first field that needs fixing', async () => {
    renderPage();

    await userEvent.click(fields().submit);

    expect(fields().key).toHaveFocus();
  });

  it('refuses an empty submit without calling the API', async () => {
    const client = renderPage();

    await userEvent.click(fields().submit);

    const f = fields();
    expect(f.key).toHaveAccessibleDescription(/נא להזין מזהה/);
    expect(f.name).toHaveAccessibleDescription('נא להזין שם לאסטרטגיה');
    expect(f.symbol).toHaveAccessibleDescription(/נא להזין את הסימבול/);
    expect(f.timeframe).toHaveAccessibleDescription('נא להזין טווח זמן');
    expect(client.admin.createBot).not.toHaveBeenCalled();
  });

  it('creates a bot and shows the webhook secret exactly once', async () => {
    const client = createFakeBotsClient();
    client.admin.createBot.mockResolvedValue({
      bot: sampleAdminBot({ id: 'bot-1' }),
      webhookSecret: 's3cr3t-webhook-value',
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    renderPage(client);
    const f = await fillValidForm();
    await userEvent.click(f.submit);

    expect(await screen.findByText('s3cr3t-webhook-value')).toBeInTheDocument();
    expect(client.admin.createBot).toHaveBeenCalledWith({
      key: 'btc-1d-strategy-1',
      name: 'BTC 1D · Strategy 1',
      symbol: 'BTCUSDT',
      timeframe: '1D',
    });

    await userEvent.click(screen.getByRole('button', { name: 'העתקה' }));
    expect(writeText).toHaveBeenCalledWith('s3cr3t-webhook-value');

    await userEvent.click(screen.getByRole('link', { name: 'למעבר לדף האסטרטגיה' }));
    expect(await screen.findByText('strategy page')).toBeInTheDocument();
  });

  it('shows that the key is already taken', async () => {
    const client = createFakeBotsClient();
    client.admin.createBot.mockRejectedValue(new ApiError(409, 'BOT_KEY_TAKEN', 'x'));
    renderPage(client);

    const f = await fillValidForm();
    await userEvent.click(f.submit);

    expect(await screen.findByRole('alert')).toHaveTextContent('כבר קיימת אסטרטגיה עם המזהה הזה');
  });

  it('redirects to /verify-email when creating reports an unverified email', async () => {
    const client = createFakeBotsClient();
    client.admin.createBot.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderPage(client);

    const f = await fillValidForm();
    await userEvent.click(f.submit);

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });
});
