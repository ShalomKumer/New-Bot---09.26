import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createFakeAuthClient, sampleUser } from '../test/fakeAuthClient.js';
import { renderApp } from '../test/render.js';
import { useLeaveGuard } from './useLeaveGuard.js';

const Page = ({ dirty }: { readonly dirty: boolean }) => {
  const guard = useLeaveGuard(dirty);
  const navigate = useNavigate();
  return (
    <>
      <Link to="/elsewhere">to another page</Link>
      <button type="button" onClick={() => guard.leaveFreely(() => navigate('/elsewhere'))}>
        save and go
      </button>
      {guard.asking && (
        <>
          <p>asking</p>
          <button type="button" onClick={guard.leave}>
            leave
          </button>
          <button type="button" onClick={guard.stay}>
            stay
          </button>
        </>
      )}
    </>
  );
};

const renderPage = (dirty: boolean, signedIn = true) => {
  const auth = createFakeAuthClient();
  if (signedIn) auth.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  renderApp(
    <Routes>
      <Route path="/" element={<Page dirty={dirty} />} />
      <Route path="/elsewhere" element={<p>another page</p>} />
    </Routes>,
    { client: auth },
  );
  return auth;
};

/** The guard knows who is signed in only once the session check is over. */
const settled = async () => {
  await screen.findByRole('link', { name: 'to another page' });
  await new Promise((resolve) => setTimeout(resolve, 20));
};

describe('useLeaveGuard (docs/design/foundations.md, ADR-2)', () => {
  it('lets a person go when nothing is unsaved', async () => {
    renderPage(false);
    await settled();

    await userEvent.click(screen.getByRole('link', { name: 'to another page' }));

    expect(await screen.findByText('another page')).toBeVisible();
  });

  it('holds a person who has unsaved changes, and says it is asking', async () => {
    renderPage(true);
    await settled();

    await userEvent.click(screen.getByRole('link', { name: 'to another page' }));

    expect(await screen.findByText('asking')).toBeVisible();
    expect(screen.queryByText('another page')).toBeNull();
  });

  it('keeps the person here on "stay", and holds the next try again', async () => {
    renderPage(true);
    await settled();
    await userEvent.click(screen.getByRole('link', { name: 'to another page' }));

    await userEvent.click(await screen.findByRole('button', { name: 'stay' }));
    expect(screen.queryByText('asking')).toBeNull();
    await userEvent.click(screen.getByRole('link', { name: 'to another page' }));

    expect(await screen.findByText('asking')).toBeVisible();
    expect(screen.queryByText('another page')).toBeNull();
  });

  it('lets the held navigation through on "leave"', async () => {
    renderPage(true);
    await settled();
    await userEvent.click(screen.getByRole('link', { name: 'to another page' }));

    await userEvent.click(await screen.findByRole('button', { name: 'leave' }));

    expect(await screen.findByText('another page')).toBeVisible();
  });

  it('does not hold the leaving the page itself asks for, though the draft is still unsaved when it starts', async () => {
    renderPage(true);
    await settled();

    await userEvent.click(screen.getByRole('button', { name: 'save and go' }));

    expect(await screen.findByText('another page')).toBeVisible();
    expect(screen.queryByText('asking')).toBeNull();
  });

  it('never holds a person who is not signed in: a draft does not stop a sign-out (iron rule S9)', async () => {
    renderPage(true, false);
    await settled();

    await userEvent.click(screen.getByRole('link', { name: 'to another page' }));

    expect(await screen.findByText('another page')).toBeVisible();
  });
});
