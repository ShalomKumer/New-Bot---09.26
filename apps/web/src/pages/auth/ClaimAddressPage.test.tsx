import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { CURRENT_LEGAL_VERSIONS } from '@app/shared';
import { ApiError, NetworkError } from '../../api/authClient.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { ClaimAddressPage } from './ClaimAddressPage.js';

const TOKEN = 'c'.repeat(43);
const PASSWORD = 'correct horse battery';

const LocationProbe = () => {
  const location = useLocation();
  // Not <output>: its implicit "status" role would collide with the page's own alerts.
  return <span data-testid="location">{location.pathname + location.search + location.hash}</span>;
};

const renderPage = (route = `/claim-address#token=${TOKEN}`) => {
  const client = createFakeAuthClient();
  client.claimAddress.mockResolvedValue(
    sampleUser({ emailVerified: true, displayName: 'דנה לוי' }),
  );
  renderApp(
    <StrictMode>
      <Routes>
        <Route path="/claim-address" element={<ClaimAddressPage />} />
        <Route path="/" element={<h1>הבית</h1>} />
        <Route path="/register" element={<p>register page</p>} />
        <Route path="/login" element={<p>login page</p>} />
      </Routes>
      <LocationProbe />
    </StrictMode>,
    { route, client },
  );
  return client;
};

const heading = () => screen.findByRole('heading', { level: 1, name: 'פתיחת חשבון בכתובת שלכם' });
const submitButton = () => screen.getByRole('button', { name: 'פתיחת החשבון' });

const fill = async (
  overrides: { name?: string; password?: string; confirmation?: string } = {},
) => {
  await userEvent.type(screen.getByLabelText('שם'), overrides.name ?? 'דנה לוי');
  await userEvent.type(screen.getByLabelText('סיסמה'), overrides.password ?? PASSWORD);
  await userEvent.type(screen.getByLabelText('אימות סיסמה'), overrides.confirmation ?? PASSWORD);
};
const tick = () => userEvent.click(screen.getByRole('checkbox'));

describe('ClaimAddressPage', () => {
  it('takes the token out of the address bar and the history entry', async () => {
    renderPage();
    await heading();
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/claim-address$/),
    );
  });

  it('reads the link from the fragment only - a token in the query string is no link', async () => {
    renderPage(`/claim-address?token=${TOKEN}`);
    expect(await screen.findByText(/הקישור חסר או שגוי/)).toBeVisible();
    expect(screen.queryByLabelText('סיסמה')).toBeNull();
  });

  it('opens nothing until the form is sent - even when the page renders twice', async () => {
    const client = renderPage();
    await heading();
    expect(client.claimAddress).not.toHaveBeenCalled();
  });

  it('sends the token with the name and password chosen here, and the versions on the screen', async () => {
    const client = renderPage();
    await heading();

    await fill({ name: '  דנה לוי  ' });
    await tick();
    await userEvent.click(submitButton());

    await waitFor(() => expect(client.claimAddress).toHaveBeenCalledTimes(1));
    expect(client.claimAddress).toHaveBeenCalledWith({
      token: TOKEN,
      password: PASSWORD,
      displayName: 'דנה לוי',
      legal: { terms: CURRENT_LEGAL_VERSIONS.terms, privacy: CURRENT_LEGAL_VERSIONS.privacy },
    });
  });

  it('signs the person in and moves on to the home page', async () => {
    renderPage();
    await heading();
    await fill();
    await tick();
    await userEvent.click(submitButton());

    expect(await screen.findByRole('heading', { name: 'הבית' })).toBeInTheDocument();
  });

  it('asks for the documents first, with the focus on the box', async () => {
    const client = renderPage();
    await heading();
    await fill();

    await userEvent.click(submitButton());

    expect(client.claimAddress).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox')).toBeInvalid();
    expect(screen.getByRole('checkbox')).toHaveFocus();
  });

  it('checks the fields before asking the server, and focuses the first wrong one', async () => {
    const client = renderPage();
    await heading();
    await fill({ name: 'ד', password: 'short', confirmation: 'other' });
    await tick();

    await userEvent.click(submitButton());

    expect(client.claimAddress).not.toHaveBeenCalled();
    expect(screen.getByLabelText('שם')).toBeInvalid();
    expect(screen.getByLabelText('סיסמה')).toBeInvalid();
    expect(screen.getByLabelText('אימות סיסמה')).toBeInvalid();
    expect(screen.getByLabelText('שם')).toHaveFocus();
  });

  it('puts a password the server refuses on the password field, opens the form again, and can be sent once more', async () => {
    const client = renderPage();
    client.claimAddress.mockRejectedValueOnce(
      new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
        { path: 'password', message: 'must not contain your email address' },
      ]),
    );
    await heading();
    await fill();
    await tick();
    await userEvent.click(submitButton());

    expect(await screen.findByText('הסיסמה אינה עומדת בדרישות')).toBeInTheDocument();
    expect(screen.getByLabelText('סיסמה')).toBeInvalid();
    expect(screen.getByLabelText('סיסמה')).toHaveFocus();
    // The form was held while it worked: it must not stay held (the link is gone from the address bar).
    await waitFor(() => expect(submitButton()).not.toHaveAttribute('aria-disabled'));
    expect(submitButton()).not.toHaveAttribute('aria-busy', 'true');
    expect(screen.getByLabelText('סיסמה')).not.toHaveAttribute('readonly');
    expect(screen.getByLabelText('שם')).not.toHaveAttribute('readonly');

    await userEvent.clear(screen.getByLabelText('סיסמה'));
    await userEvent.clear(screen.getByLabelText('אימות סיסמה'));
    await userEvent.type(screen.getByLabelText('סיסמה'), 'another good password');
    await userEvent.type(screen.getByLabelText('אימות סיסמה'), 'another good password');
    await userEvent.click(submitButton());

    await waitFor(() => expect(client.claimAddress).toHaveBeenCalledTimes(2));
    expect(client.claimAddress).toHaveBeenLastCalledWith(
      expect.objectContaining({ token: TOKEN, password: 'another good password' }),
    );
  });

  it('says the link is dead, and offers to ask for another, when it is spent or expired', async () => {
    const client = renderPage();
    client.claimAddress.mockRejectedValue(
      new ApiError(400, 'INVALID_ADDRESS_CLAIM_TOKEN', 'This link is invalid'),
    );
    await heading();
    await fill();
    await tick();
    await userEvent.click(submitButton());

    expect(
      await screen.findByText(/הקישור אינו תקין, שפג תוקפו או שכבר נעשה בו שימוש/),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'פתיחת החשבון' })).toBeNull();
    await userEvent.click(screen.getByRole('link', { name: 'להרשמה' }));
    expect(await screen.findByText('register page')).toBeInTheDocument();
  });

  it('treats a token the API calls malformed (a link cut short in a mail) as a dead link', async () => {
    const client = renderPage();
    client.claimAddress.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
        { path: 'token', message: 'must be an address-claim token' },
      ]),
    );
    await heading();
    await fill();
    await tick();
    await userEvent.click(submitButton());

    expect(await screen.findByRole('link', { name: 'להרשמה' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'פתיחת החשבון' })).toBeNull();
  });

  it('takes an empty token for no link at all', async () => {
    renderPage('/claim-address#token=');
    expect(await screen.findByText(/הקישור חסר או שגוי/)).toBeVisible();
    expect(screen.queryByLabelText('סיסמה')).toBeNull();
  });

  it('does not tell the person to reload when the documents changed: the link would be lost with the page', async () => {
    const client = renderPage();
    client.claimAddress.mockRejectedValue(
      new ApiError(409, 'LEGAL_VERSION_OUTDATED', 'The documents were updated'),
    );
    await heading();
    await fill();
    await tick();
    await userEvent.click(submitButton());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('פתחו שוב את הקישור מהאימייל');
    expect(alert).not.toHaveTextContent('רעננו');
    await waitFor(() => expect(submitButton()).not.toHaveAttribute('aria-disabled'));
  });

  it('sends the person to sign in when the address was taken meanwhile', async () => {
    const client = renderPage();
    client.claimAddress.mockRejectedValue(
      new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists'),
    );
    await heading();
    await fill();
    await tick();
    await userEvent.click(submitButton());

    expect(await screen.findByText('כבר קיים חשבון עם האימייל הזה')).toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'להתחברות' }));
    expect(await screen.findByText('login page')).toBeInTheDocument();
  });

  it('keeps the form, and the link, when the answer says nothing about the link', async () => {
    const client = renderPage();
    client.claimAddress.mockRejectedValueOnce(new NetworkError());
    await heading();
    await fill();
    await tick();
    await userEvent.click(submitButton());

    expect(await screen.findByText('אין חיבור לשרת. בדקו את החיבור ונסו שוב')).toBeVisible();
    await waitFor(() => expect(submitButton()).toBeEnabled());

    await userEvent.click(submitButton());
    await waitFor(() => expect(client.claimAddress).toHaveBeenCalledTimes(2));
    expect(client.claimAddress).toHaveBeenLastCalledWith(expect.objectContaining({ token: TOKEN }));
  });

  it('cannot be sent twice while it works', async () => {
    const client = renderPage();
    let finish: (value: ReturnType<typeof sampleUser>) => void = () => {};
    client.claimAddress.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await heading();
    await fill();
    await tick();

    await userEvent.click(submitButton());
    await userEvent.click(screen.getByRole('button', { name: /פתיחת החשבון/ }));

    expect(client.claimAddress).toHaveBeenCalledTimes(1);
    finish(sampleUser({ emailVerified: true }));
  });

  it('says so when the address holds no token', async () => {
    renderPage('/claim-address');
    expect(await screen.findByText(/הקישור חסר או שגוי/)).toBeVisible();
    expect(screen.queryByLabelText('סיסמה')).toBeNull();
    expect(screen.getByRole('link', { name: 'להרשמה' })).toBeVisible();
  });

  it('never shows an address: the link holds none', async () => {
    renderPage();
    await heading();
    expect(screen.queryByText(/@/)).toBeNull();
  });
});

describe('ClaimAddressPage - the card of the new look (docs/design/auth.md, page 5 and rules 2, 4, 7 and 9)', () => {
  const peek = () => document.querySelector('[data-or="peek"]') as HTMLElement;

  it('is a page of the new look: its scope, one h1 in the card with Or over it, and a tab title', async () => {
    renderPage();

    const card = ((await heading()) as HTMLElement).parentElement as HTMLElement;
    expect(document.querySelector('[data-look="dna"]')).not.toBeNull();
    expect(card).toContainElement(peek());
    expect(document.title).toBe('פתיחת חשבון בכתובת שלכם · מסחר אוטומטי');
  });

  it('puts the deletion of the unverified account in a note of its own with an icon, in the same words', async () => {
    renderPage();
    await heading();

    const note = screen
      .getByText('החשבון שלא אומת, שנרשם קודם על הכתובת הזו, יימחק.')
      .closest('div[class*="rounded-alert"]') as HTMLElement;
    expect(note.querySelector('svg')).not.toBeNull();
    expect(note).toHaveClass('border-line-strong');
    // ...and not inside the paragraph that says what the link does.
    expect(screen.getByText(/הקישור שקיבלתם באימייל פותח חשבון חדש/)).not.toHaveTextContent(
      'יימחק',
    );
  });

  it('has Or calm to begin with, shut-eyed at both passwords, and looking at the name; it looks straight at the documents box', async () => {
    renderPage();
    await heading();
    expect(peek()).toHaveAttribute('data-mood', 'calm');

    await userEvent.click(screen.getByLabelText('סיסמה'));
    expect(peek()).toHaveAttribute('data-shut', 'true');
    await userEvent.click(screen.getByLabelText('אימות סיסמה'));
    expect(peek()).toHaveAttribute('data-shut', 'true');
    await userEvent.click(screen.getByLabelText('שם'));
    expect(peek()).toHaveAttribute('data-shut', 'false');
    await userEvent.click(screen.getByRole('checkbox'));
    expect(peek()).toHaveAttribute('data-shut', 'false');
  });

  it('has Or sad when the fields are refused, and plays the sink again for the next try', async () => {
    renderPage();
    await heading();

    await userEvent.click(submitButton());
    expect(peek()).toHaveAttribute('data-mood', 'sad');
    const first = peek().querySelector('[data-reaction]');

    await userEvent.click(submitButton());
    await waitFor(() => expect(peek().querySelector('[data-reaction]')).not.toBe(first));
  });

  it('shows a dead link as one alert and one orange button, nothing else, with Or sad', async () => {
    const client = renderPage();
    client.claimAddress.mockRejectedValue(new ApiError(400, 'INVALID_ADDRESS_CLAIM_TOKEN', 'x'));
    await heading();
    await fill();
    await tick();
    await userEvent.click(submitButton());

    const next = await screen.findByRole('link', { name: 'להרשמה' });

    expect(next).toHaveClass('bg-cta', 'w-full');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByLabelText('סיסמה')).not.toBeInTheDocument();
    expect(peek()).toHaveAttribute('data-mood', 'sad');
  });

  it('sends the person to sign in, with the one orange button, when the address was taken meanwhile', async () => {
    const client = renderPage();
    client.claimAddress.mockRejectedValue(new ApiError(409, 'EMAIL_TAKEN', 'x'));
    await heading();
    await fill();
    await tick();
    await userEvent.click(submitButton());

    expect(await screen.findByRole('link', { name: 'להתחברות' })).toHaveClass('bg-cta');
    expect(peek()).toHaveAttribute('data-mood', 'sad');
  });

  it('shows a missing link as one alert and one orange button to registration, with Or sad', async () => {
    renderPage(`/claim-address?token=${TOKEN}`);

    expect(await screen.findByText(/הקישור חסר או שגוי/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'להרשמה' })).toHaveClass('bg-cta');
    expect(peek()).toHaveAttribute('data-mood', 'sad');
  });

  it('makes the submit the one orange button of the form', async () => {
    renderPage();
    await heading();

    expect(submitButton()).toHaveClass('bg-cta');
  });
});
