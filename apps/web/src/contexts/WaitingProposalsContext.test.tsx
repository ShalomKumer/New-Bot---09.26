import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/http.js';
import { createFakeAuthClient, sampleUser } from '../test/fakeAuthClient.js';
import { createFakeProposalsClient, sampleProposal } from '../test/fakeProposalsClient.js';
import { renderApp } from '../test/render.js';
import { useWaitingProposals } from './WaitingProposalsContext.js';

// What waits for the person's decision (docs/design/data-pages.md, rule 27): read when a page loads, never announced live, and only asked
// of an account that can use the proposals - the route is closed to the rest, and a question sure to be refused must not be asked.

const Probe = () => {
  const { count, connectionIds, refresh } = useWaitingProposals();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="count">{count}</p>
      <p data-testid="ids">{[...connectionIds].sort().join(',')}</p>
      <button type="button" onClick={refresh}>
        refresh
      </button>
      <button type="button" onClick={() => void navigate('/elsewhere')}>
        go
      </button>
    </>
  );
};

const renderProbe = ({
  user,
  proposalsClient = createFakeProposalsClient(),
}: {
  user: ReturnType<typeof sampleUser> | null;
  proposalsClient?: ReturnType<typeof createFakeProposalsClient>;
}) => {
  const client = createFakeAuthClient();
  if (user !== null) client.me.mockResolvedValue(user);
  renderApp(
    <Routes>
      <Route path="/" element={<Probe />} />
      <Route path="/elsewhere" element={<Probe />} />
    </Routes>,
    { client, proposalsClient },
  );
  return proposalsClient;
};

const count = () => screen.getByTestId('count').textContent;
const verified = sampleUser({ emailVerified: true });

describe('WaitingProposalsContext', () => {
  it('holds how many proposals wait and for which bots', async () => {
    const proposalsClient = createFakeProposalsClient();
    proposalsClient.listWaiting.mockResolvedValue([
      sampleProposal({ id: 'p1', connectionId: 'c1' }),
      sampleProposal({ id: 'p2', connectionId: 'c2' }),
    ]);
    renderProbe({ user: verified, proposalsClient });

    await waitFor(() => expect(count()).toBe('2'));
    expect(screen.getByTestId('ids')).toHaveTextContent('c1,c2');
    // One question for all the bots, never one per bot.
    expect(proposalsClient.listWaiting).toHaveBeenCalledWith();
  });

  it('asks nothing of a visitor', async () => {
    const proposalsClient = renderProbe({ user: null });
    await screen.findByTestId('count');
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(proposalsClient.listWaiting).not.toHaveBeenCalled();
    expect(count()).toBe('0');
  });

  it('asks nothing of an account that has not verified its address: the route is closed to it', async () => {
    const proposalsClient = renderProbe({ user: sampleUser({ emailVerified: false }) });
    await screen.findByTestId('count');
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(proposalsClient.listWaiting).not.toHaveBeenCalled();
    expect(count()).toBe('0');
  });

  it('asks again for every page that loads', async () => {
    const proposalsClient = renderProbe({ user: verified });
    await waitFor(() => expect(proposalsClient.listWaiting).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByRole('button', { name: 'go' }));

    await waitFor(() => expect(proposalsClient.listWaiting).toHaveBeenCalledTimes(2));
  });

  it('asks again when told to, after a decision', async () => {
    const proposalsClient = createFakeProposalsClient();
    proposalsClient.listWaiting.mockResolvedValueOnce([sampleProposal()]);
    renderProbe({ user: verified, proposalsClient });
    await waitFor(() => expect(count()).toBe('1'));
    proposalsClient.listWaiting.mockResolvedValue([]);

    await userEvent.click(screen.getByRole('button', { name: 'refresh' }));

    await waitFor(() => expect(count()).toBe('0'));
    expect(screen.getByTestId('ids')).toHaveTextContent('');
  });

  it('says nothing and shows nothing when it cannot read, and tries again at the next page', async () => {
    const proposalsClient = createFakeProposalsClient();
    proposalsClient.listWaiting.mockRejectedValue(new ApiError(429, 'TOO_MANY_REQUESTS', 'x'));
    renderProbe({ user: verified, proposalsClient });

    await waitFor(() => expect(proposalsClient.listWaiting).toHaveBeenCalledTimes(1));
    expect(count()).toBe('0');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    proposalsClient.listWaiting.mockResolvedValue([sampleProposal()]);

    await userEvent.click(screen.getByRole('button', { name: 'go' }));

    await waitFor(() => expect(count()).toBe('1'));
  });

  it('is not a live region: a number that changes is never announced', async () => {
    const proposalsClient = createFakeProposalsClient();
    proposalsClient.listWaiting.mockResolvedValue([sampleProposal()]);
    renderProbe({ user: verified, proposalsClient });

    await waitFor(() => expect(count()).toBe('1'));

    // The page has its own polite region for what is said on purpose; the number is in none of them.
    expect(
      screen.getByTestId('count').closest('[aria-live], [role="status"], [role="alert"]'),
    ).toBeNull();
  });

  it('lets only the latest answer stand: a slow answer of an earlier page cannot overwrite the one that follows', async () => {
    const proposalsClient = createFakeProposalsClient();
    let answerFirst!: (value: ReturnType<typeof sampleProposal>[]) => void;
    proposalsClient.listWaiting
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answerFirst = resolve;
        }),
      )
      .mockResolvedValue([]);
    renderProbe({ user: verified, proposalsClient });
    await waitFor(() => expect(proposalsClient.listWaiting).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    await waitFor(() => expect(proposalsClient.listWaiting).toHaveBeenCalledTimes(2));
    answerFirst([sampleProposal()]);
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(count()).toBe('0');
  });
});
