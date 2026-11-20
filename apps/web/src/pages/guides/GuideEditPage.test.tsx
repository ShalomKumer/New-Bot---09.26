import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/http.js';
import { createFakeBotsClient, sampleGuide } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { GuideEditPage } from './GuideEditPage.js';

const Where = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search}`}</p>;
};

const renderPage = (botsClient = createFakeBotsClient(), route = '/guides/binance/edit') => {
  renderApp(
    <Routes>
      <Route path="/guides/:exchange/edit" element={<GuideEditPage />} />
      <Route path="*" element={<Where />} />
    </Routes>,
    { route, botsClient },
  );
  return botsClient;
};

const where = () => screen.getByTestId('where').textContent;

const RETURN = encodeURIComponent('/strategies/bot-1/start?exchange=binance&step=3');

describe('GuideEditPage', () => {
  it('opens the editor of the exchange named in the address, with its guide', async () => {
    const client = createFakeBotsClient();
    client.getGuide.mockResolvedValue(sampleGuide());
    renderPage(client);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'עריכת המדריך ל-Binance' }),
    ).toBeInTheDocument();
    expect(client.getGuide).toHaveBeenCalledWith('binance');
  });

  it('is "not found" for an exchange the site does not know', () => {
    renderPage(createFakeBotsClient(), '/guides/kraken/edit');

    expect(screen.getByText('הדף לא נמצא')).toBeInTheDocument();
  });

  it('goes back to the very screen the operator left when they cancel, step and exchange kept', async () => {
    const client = createFakeBotsClient();
    client.getGuide.mockResolvedValue(sampleGuide());
    renderPage(client, `/guides/binance/edit?return=${RETURN}`);
    await screen.findByRole('heading', { level: 2, name: 'עריכת המדריך ל-Binance' });

    await userEvent.click(screen.getByRole('button', { name: /ביטול|חזרה/ }));

    expect(where()).toBe('/strategies/bot-1/start?exchange=binance&step=3');
  });

  it.each([
    ['nothing', ''],
    [
      'an address on another site',
      `?return=${encodeURIComponent('https://evil.example/strategies/a/start')}`,
    ],
    ['another page of this app', `?return=${encodeURIComponent('/account')}`],
  ])('goes to the strategies when the way back is %s', async (_name, query) => {
    const client = createFakeBotsClient();
    client.getGuide.mockResolvedValue(sampleGuide());
    renderPage(client, `/guides/binance/edit${query}`);
    await screen.findByRole('heading', { level: 2, name: 'עריכת המדריך ל-Binance' });

    await userEvent.click(screen.getByRole('button', { name: /ביטול|חזרה/ }));

    expect(where()).toBe('/strategies');
  });

  it('says that something went wrong, by the code, when the guide cannot be read', async () => {
    const client = createFakeBotsClient();
    client.getGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'a secret detail'));
    renderPage(client);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('משהו השתבש');
    expect(alert).not.toHaveTextContent('a secret detail');
  });

  it('offers a retry and a way back when the guide cannot be read, and the retry reads it again', async () => {
    const client = createFakeBotsClient();
    client.getGuide.mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    client.getGuide.mockResolvedValueOnce(sampleGuide());
    renderPage(client, `/guides/binance/edit?return=${RETURN}`);

    expect(await screen.findByRole('alert')).toHaveTextContent('משהו השתבש');
    await userEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'עריכת המדריך ל-Binance' }),
    ).toBeInTheDocument();
    expect(client.getGuide).toHaveBeenCalledTimes(2);
  });

  it('goes back from the failed load to the screen the operator left', async () => {
    const client = createFakeBotsClient();
    client.getGuide.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'x'));
    renderPage(client, `/guides/binance/edit?return=${RETURN}`);
    await screen.findByRole('alert');

    await userEvent.click(screen.getByRole('button', { name: 'חזרה' }));

    expect(where()).toBe('/strategies/bot-1/start?exchange=binance&step=3');
  });

  it('sends a person whose email is not verified to verify it', async () => {
    const client = createFakeBotsClient();
    client.getGuide.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));
    renderApp(
      <Routes>
        <Route path="/guides/:exchange/edit" element={<GuideEditPage />} />
        <Route path="/verify-email" element={<p>verify page</p>} />
      </Routes>,
      { route: '/guides/binance/edit', botsClient: client },
    );

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });
});
