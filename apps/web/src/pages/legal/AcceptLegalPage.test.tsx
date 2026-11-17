import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { CURRENT_LEGAL_VERSIONS } from '@app/shared';
import { ApiError } from '../../api/authClient.js';
import { RequireAuth } from '../../components/auth/guards.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { AcceptLegalPage } from './AcceptLegalPage.js';

const Destination = () => {
  const location = useLocation();
  return (
    <p>
      destination {location.pathname}
      {location.search}
    </p>
  );
};

const renderPage = (
  pending: readonly ('terms' | 'privacy')[] = ['terms', 'privacy'],
  { from }: { from?: { pathname: string; search: string } } = {},
) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: pending }));
  client.acceptLegal.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: [] }));
  renderApp(
    <Routes>
      <Route element={<RequireAuth />}>
        <Route path="/legal/accept" element={<AcceptLegalPage />} />
      </Route>
      <Route path="*" element={<Destination />} />
    </Routes>,
    { route: { pathname: '/legal/accept', state: from === undefined ? null : { from } }, client },
  );
  return client;
};

const box = () => screen.findByRole('checkbox');
const submit = () => userEvent.click(screen.getByRole('button', { name: 'אישור והמשך' }));

describe('AcceptLegalPage', () => {
  it('asks for both documents, each linked to its own page, and for being 18 or older', async () => {
    renderPage();

    const checkbox = await box();
    expect(checkbox).toHaveAccessibleName(/תנאי השימוש.*מדיניות הפרטיות.*18 או יותר/);
    expect(screen.getByRole('link', { name: /תנאי השימוש/ })).toHaveAttribute(
      'href',
      '/legal/terms',
    );
    expect(screen.getByRole('link', { name: /מדיניות הפרטיות/ })).toHaveAttribute(
      'href',
      '/legal/privacy',
    );
  });

  it('asks only for what is pending when one of them is already accepted', async () => {
    renderPage(['privacy']);

    await box();
    expect(screen.getByRole('link', { name: /מדיניות הפרטיות/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /תנאי השימוש/ })).not.toBeInTheDocument();
  });

  it('does not accept without the tick: says why, focuses the box, sends nothing', async () => {
    const client = renderPage();
    await box();

    await submit();

    expect(client.acceptLegal).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox')).toHaveFocus();
    expect(screen.getByRole('checkbox')).toHaveAccessibleDescription('יש לאשר כדי להמשיך');
  });

  it('accepts the versions that are on screen - both, even when one was pending - and goes on', async () => {
    const client = renderPage(['privacy']);
    await userEvent.click(await box());

    await submit();

    expect(client.acceptLegal).toHaveBeenCalledWith({
      terms: CURRENT_LEGAL_VERSIONS.terms,
      privacy: CURRENT_LEGAL_VERSIONS.privacy,
    });
    expect(await screen.findByText('destination /')).toBeInTheDocument();
  });

  it('brings the person back to where they were going', async () => {
    renderPage(['terms', 'privacy'], {
      from: { pathname: '/strategies/bot-1/start', search: '?exchange=binance' },
    });
    await userEvent.click(await box());

    await submit();

    expect(
      await screen.findByText('destination /strategies/bot-1/start?exchange=binance'),
    ).toBeInTheDocument();
  });

  it('does not follow a way back that leaves the site', async () => {
    renderPage(['terms', 'privacy'], { from: { pathname: '//evil.example', search: '' } });
    await userEvent.click(await box());

    await submit();

    expect(await screen.findByText('destination /')).toBeInTheDocument();
  });

  it('shows the answer in Hebrew, never the server text, when the texts moved - and keeps the tick', async () => {
    const client = renderPage();
    client.acceptLegal.mockRejectedValue(new ApiError(409, 'LEGAL_VERSION_OUTDATED', 'raw text'));
    await userEvent.click(await box());

    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('רעננו את הדף');
    expect(screen.getByRole('alert')).not.toHaveTextContent('raw text');
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(screen.getByRole('button', { name: 'אישור והמשך' })).toBeEnabled();
  });

  it('does not send twice while the first is on its way', async () => {
    const client = renderPage();
    client.acceptLegal.mockReturnValue(new Promise(() => undefined));
    await userEvent.click(await box());

    await submit();
    await userEvent.type(screen.getByRole('checkbox'), '{Enter}');

    expect(client.acceptLegal).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-disabled', 'true');
  });

  it('sends an account with nothing pending straight on', async () => {
    renderPage([]);

    expect(await screen.findByText('destination /')).toBeInTheDocument();
  });

  it('has the page’s one heading, the one orange button, and no character: a page of law', async () => {
    renderPage();
    await box();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'אישור תנאי השימוש' })).toBeVisible();
    const submits = screen
      .getAllByRole('button')
      .filter((button) => button.getAttribute('type') === 'submit');
    expect(submits).toHaveLength(1);
    expect(submits[0]).toHaveTextContent('אישור והמשך');
    expect(document.querySelector('[data-mood]')).toBeNull();
  });

  it('names the date of each text being accepted, so the person sees which version it is', async () => {
    renderPage();
    await box();

    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'P' && /^נוסח תנאי השימוש מיום/.test(element.textContent ?? ''),
      ),
    ).toHaveTextContent(
      'נוסח תנאי השימוש מיום 10 באוקטובר 2026 · נוסח מדיניות הפרטיות מיום 15 באוקטובר 2026',
    );
    const times = [...document.querySelectorAll('time')];
    expect(times.map((time) => time.getAttribute('datetime'))).toEqual([
      CURRENT_LEGAL_VERSIONS.terms,
      CURRENT_LEGAL_VERSIONS.privacy,
    ]);
  });

  it('names only the date of what is pending when one of them is already accepted', async () => {
    renderPage(['privacy']);
    await box();

    expect(screen.queryByText(/נוסח תנאי השימוש מיום/)).not.toBeInTheDocument();
    expect(screen.getByText(/נוסח מדיניות הפרטיות מיום/)).toBeInTheDocument();
  });

  describe('for whoever does not agree: the note with the way out (docs/design/legal.md, round 3)', () => {
    /** The card the note is in: the header has a sign-out of its own, which is not what is tested here. */
    const card = () => screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;

    it('has a sign-out inside the card, and the way to the page where a bot is stopped', async () => {
      renderPage();
      await box();

      expect(within(card()).getByRole('button', { name: 'התנתקות' })).toBeInTheDocument();
      expect(within(card()).getByRole('link', { name: 'בוטים' })).toHaveAttribute('href', '/bots');
    });

    it('signs out when it is pressed, so declining is possible', async () => {
      const client = renderPage();
      await box();

      await userEvent.click(within(card()).getByRole('button', { name: 'התנתקות' }));

      await waitFor(() => expect(client.logout).toHaveBeenCalled());
    });

    it('never shows a sign-out that failed as done: it says the account is still open, and the button stays', async () => {
      const client = renderPage();
      client.logout.mockRejectedValue(new Error('network'));
      await box();

      await userEvent.click(within(card()).getByRole('button', { name: 'התנתקות' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('החשבון עדיין פתוח בדפדפן הזה');
      expect(within(card()).getByRole('button', { name: 'התנתקות' })).toBeInTheDocument();
      expect(screen.getByRole('checkbox')).toBeInTheDocument();
    });
  });

  it("leaves the navigation bar's sign-out within reach too", async () => {
    renderPage();
    await box();

    expect(screen.getAllByRole('button', { name: 'התנתקות' })).toHaveLength(2);
  });
});
