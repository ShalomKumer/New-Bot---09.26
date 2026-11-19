import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { ConfirmEmailChangePage } from './ConfirmEmailChangePage.js';

const TOKEN = 'a'.repeat(43);
const NEW_EMAIL = 'dana.new@example.com';

const LocationProbe = () => {
  const location = useLocation();
  // Not <output>: its implicit "status" role would collide with the page's own alerts.
  return <span data-testid="location">{location.pathname + location.search}</span>;
};

const renderPage = (
  route = `/account/confirm-email?token=${TOKEN}`,
  configure: (client: ReturnType<typeof createFakeAuthClient>) => void = () => {},
) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  client.confirmEmailChange.mockResolvedValue(
    sampleUser({ emailVerified: true, email: NEW_EMAIL }),
  );
  configure(client);
  renderApp(
    <StrictMode>
      <Routes>
        <Route path="/account/confirm-email" element={<ConfirmEmailChangePage />} />
      </Routes>
      <LocationProbe />
    </StrictMode>,
    { route, client },
  );
  return client;
};

const heading = () => screen.findByRole('heading', { level: 1, name: 'החלפת כתובת אימייל' });

describe('ConfirmEmailChangePage', () => {
  it('redeems the link once, even when the page renders twice, and says what the address is now', async () => {
    const client = renderPage();
    await heading();

    expect(await screen.findByText(NEW_EMAIL)).toBeInTheDocument();
    expect(screen.getByText(/כל המכשירים האחרים נותקו/)).toBeInTheDocument();
    expect(client.confirmEmailChange).toHaveBeenCalledExactlyOnceWith(TOKEN);
    expect(screen.getByRole('link', { name: 'לחשבון שלי' })).toHaveAttribute('href', '/account');
  });

  it('takes the token out of the address bar', async () => {
    renderPage();
    await heading();

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/account\/confirm-email$/),
    );
  });

  it('shows that it is working, with nothing to press, until the answer comes', async () => {
    let finish: (() => void) | undefined;
    renderPage(`/account/confirm-email?token=${TOKEN}`, (c) =>
      c.confirmEmailChange.mockReturnValue(
        new Promise((resolve) => {
          finish = () => resolve(sampleUser({ emailVerified: true, email: NEW_EMAIL }));
        }),
      ),
    );

    expect(await screen.findByRole('status')).toHaveTextContent('מאשרים את הכתובת החדשה');
    expect(screen.queryByRole('link', { name: 'לחשבון שלי' })).not.toBeInTheDocument();

    finish?.();
    expect(await screen.findByRole('link', { name: 'לחשבון שלי' })).toBeInTheDocument();
  });

  it('moves the focus to the page when the outcome replaces the note', async () => {
    renderPage();
    await screen.findByRole('link', { name: 'לחשבון שלי' });

    // The focus moves in an effect, which may run a moment after the outcome is on screen.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('says a link that does not work, without saying why, and leads back to the account', async () => {
    renderPage(undefined, (c) =>
      c.confirmEmailChange.mockRejectedValue(
        new ApiError(400, 'INVALID_EMAIL_CHANGE_TOKEN', 'invalid'),
      ),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'הקישור אינו תקין או שפג תוקפו. ודאו שאתם מחוברים לחשבון שביקש את ההחלפה',
    );
    expect(screen.getByRole('link', { name: 'לחשבון שלי' })).toBeInTheDocument();
  });

  it('says what to do when the account changed under the write: ask again, not refresh', async () => {
    renderPage(undefined, (c) =>
      c.confirmEmailChange.mockRejectedValue(new ApiError(409, 'ACCOUNT_CHANGED', 'changed')),
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('בקשו את ההחלפה מחדש');
    expect(alert).not.toHaveTextContent('רעננו');
    expect(screen.queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
  });

  it('offers no retry for a link that is dead, or a taken address', async () => {
    renderPage(undefined, (c) =>
      c.confirmEmailChange.mockRejectedValue(
        new ApiError(400, 'INVALID_EMAIL_CHANGE_TOKEN', 'invalid'),
      ),
    );

    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
  });

  it.each([
    ['a malformed link', new ApiError(400, 'VALIDATION_ERROR', 'invalid')],
    ['a suspended account', new ApiError(403, 'ACCOUNT_SUSPENDED', 'suspended')],
  ])('offers no retry for %s: it would only fail the same way', async (_name, error) => {
    renderPage(undefined, (c) => c.confirmEmailChange.mockRejectedValue(error));

    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
  });

  it('offers a retry for a server error, which says nothing about the link', async () => {
    renderPage(undefined, (c) =>
      c.confirmEmailChange.mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE', 'down')),
    );

    // A server error may have come after the write: the person is told the address may have changed.
    expect(await screen.findByRole('alert')).toHaveTextContent('ייתכן שהכתובת כבר הוחלפה');
    expect(screen.getByRole('button', { name: 'נסו שוב' })).toBeInTheDocument();
  });

  it('lets the person try the same link again after a failure that says nothing about it', async () => {
    const client = renderPage(undefined, (c) =>
      c.confirmEmailChange.mockRejectedValueOnce(new NetworkError()),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');

    await userEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));

    expect(await screen.findByText(NEW_EMAIL)).toBeInTheDocument();
    // The same token, from the page's memory: the address bar no longer has it.
    expect(client.confirmEmailChange).toHaveBeenNthCalledWith(2, TOKEN);
    expect(client.confirmEmailChange).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
  });

  it('says plainly that the address was taken meanwhile', async () => {
    renderPage(undefined, (c) =>
      c.confirmEmailChange.mockRejectedValue(new ApiError(409, 'EMAIL_TAKEN', 'taken')),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('הכתובת נתפסה בינתיים');
  });

  it('says so when there is no connection', async () => {
    renderPage(undefined, (c) => c.confirmEmailChange.mockRejectedValue(new NetworkError()));
    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
  });

  it('has nothing to redeem without a token, and asks nothing of the API', async () => {
    const client = renderPage('/account/confirm-email');

    expect(await screen.findByRole('alert')).toHaveTextContent('הקישור חסר או שגוי');
    expect(client.confirmEmailChange).not.toHaveBeenCalled();
  });
});

/** What a page may carry, as the design has it (docs/design/account.md, round 4): the character, and the buttons that are filled. */
const orOf = () => document.querySelector<HTMLElement>('[data-or="peek"]');
const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    /\bbg-(cta|danger)\b/.test(element.className),
  );

describe('ConfirmEmailChangePage - Or and the card (docs/design/account.md, round 4)', () => {
  it('cheers when the address is changed, and shows the new one highlighted, left to right', async () => {
    renderPage();
    await heading();

    const address = await screen.findByText(NEW_EMAIL);
    expect(address).toHaveAttribute('dir', 'ltr');
    expect(address.className).toContain('bg-butter');
    expect(orOf()).toHaveAttribute('data-mood', 'cheer');
    expect(filledOnes()).toEqual([screen.getByRole('link', { name: 'לחשבון שלי' })]);
  });

  it('is sad for a link that cannot work, and the way back is the orange button', async () => {
    renderPage(undefined, (c) =>
      c.confirmEmailChange.mockRejectedValue(new ApiError(400, 'INVALID_TOKEN', 'bad')),
    );
    await heading();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(orOf()).toHaveAttribute('data-mood', 'sad');
    expect(screen.queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
    expect(filledOnes()).toEqual([screen.getByRole('link', { name: 'לחשבון שלי' })]);
  });

  it('where a retry can work, "נסו שוב" is the orange button and the way back a text link', async () => {
    renderPage(undefined, (c) => c.confirmEmailChange.mockRejectedValue(new NetworkError()));
    await heading();

    const retry = await screen.findByRole('button', { name: 'נסו שוב' });
    expect(filledOnes()).toEqual([retry]);
    expect(screen.getByRole('link', { name: 'לחשבון שלי' }).className).not.toContain('bg-cta');
  });
});
