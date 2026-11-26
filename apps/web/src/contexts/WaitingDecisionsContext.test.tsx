import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/http.js';
import { createFakeAuthClient, sampleUser } from '../test/fakeAuthClient.js';
import { createFakeHeldOrdersClient, sampleHeldOrder } from '../test/fakeHeldOrdersClient.js';
import { createFakeProposalsClient, sampleProposal } from '../test/fakeProposalsClient.js';
import { renderApp } from '../test/render.js';
import { useWaitingDecisions } from './WaitingDecisionsContext.js';

// What waits for the person's decision (docs/design/data-pages.md, rule 27): the proposals of their manual bots and the orders that wait for
// them after their exchange did not answer. Read when a page loads, never announced live, and only asked of an account that can use them - the
// routes are closed to the rest, and a question sure to be refused must not be asked.

const sorted = (ids: ReadonlySet<string>): string => [...ids].sort().join(',');

const Probe = () => {
  const { count, proposalCount, heldCount, proposalBotIds, heldBotIds, refresh } =
    useWaitingDecisions();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="count">{count}</p>
      <p data-testid="kinds">{`${String(proposalCount)}/${String(heldCount)}`}</p>
      <p data-testid="proposal-ids">{sorted(proposalBotIds)}</p>
      <p data-testid="held-ids">{sorted(heldBotIds)}</p>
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
  heldOrdersClient = createFakeHeldOrdersClient(),
}: {
  user: ReturnType<typeof sampleUser> | null;
  proposalsClient?: ReturnType<typeof createFakeProposalsClient>;
  heldOrdersClient?: ReturnType<typeof createFakeHeldOrdersClient>;
}) => {
  const client = createFakeAuthClient();
  if (user !== null) client.me.mockResolvedValue(user);
  renderApp(
    <Routes>
      <Route path="/" element={<Probe />} />
      <Route path="/elsewhere" element={<Probe />} />
    </Routes>,
    { client, proposalsClient, heldOrdersClient },
  );
  return { proposalsClient, heldOrdersClient };
};

const count = () => screen.getByTestId('count').textContent;
const verified = sampleUser({ emailVerified: true });
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

describe('WaitingDecisionsContext', () => {
  it('counts the proposals and the orders that wait together, and says which bot has which', async () => {
    const proposalsClient = createFakeProposalsClient();
    proposalsClient.listWaiting.mockResolvedValue([
      sampleProposal({ id: 'p1', connectionId: 'c1' }),
      sampleProposal({ id: 'p2', connectionId: 'c2' }),
    ]);
    const heldOrdersClient = createFakeHeldOrdersClient();
    heldOrdersClient.list.mockResolvedValue([sampleHeldOrder({ id: 'o1', connectionId: 'c3' })]);
    renderProbe({ user: verified, proposalsClient, heldOrdersClient });

    await waitFor(() => expect(count()).toBe('3'));
    expect(screen.getByTestId('kinds')).toHaveTextContent('2/1');
    expect(screen.getByTestId('proposal-ids')).toHaveTextContent('c1,c2');
    expect(screen.getByTestId('held-ids')).toHaveTextContent('c3');
    // One question for all the bots, never one per bot.
    expect(proposalsClient.listWaiting).toHaveBeenCalledWith();
    expect(heldOrdersClient.list).toHaveBeenCalledWith();
  });

  it('asks nothing of a visitor', async () => {
    const { proposalsClient, heldOrdersClient } = renderProbe({ user: null });
    await screen.findByTestId('count');
    await settle();

    expect(proposalsClient.listWaiting).not.toHaveBeenCalled();
    expect(heldOrdersClient.list).not.toHaveBeenCalled();
    expect(count()).toBe('0');
  });

  it('asks nothing of an account that has not verified its address: the routes are closed to it', async () => {
    const { proposalsClient, heldOrdersClient } = renderProbe({
      user: sampleUser({ emailVerified: false }),
    });
    await screen.findByTestId('count');
    await settle();

    expect(proposalsClient.listWaiting).not.toHaveBeenCalled();
    expect(heldOrdersClient.list).not.toHaveBeenCalled();
    expect(count()).toBe('0');
  });

  it('asks again for every page that loads', async () => {
    const { proposalsClient, heldOrdersClient } = renderProbe({ user: verified });
    await waitFor(() => expect(heldOrdersClient.list).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByRole('button', { name: 'go' }));

    await waitFor(() => expect(heldOrdersClient.list).toHaveBeenCalledTimes(2));
    expect(proposalsClient.listWaiting).toHaveBeenCalledTimes(2);
  });

  it('asks again when told to, after a decision', async () => {
    const heldOrdersClient = createFakeHeldOrdersClient();
    heldOrdersClient.list.mockResolvedValueOnce([sampleHeldOrder()]);
    renderProbe({ user: verified, heldOrdersClient });
    await waitFor(() => expect(count()).toBe('1'));

    await userEvent.click(screen.getByRole('button', { name: 'refresh' }));

    await waitFor(() => expect(count()).toBe('0'));
    expect(screen.getByTestId('held-ids')).toHaveTextContent('');
  });

  it.each([
    ['the proposals', 'proposals'],
    ['the held orders', 'held'],
  ] as const)(
    'shows no number at all when it cannot read %s: a smaller number would be a false one',
    async (_, failing) => {
      const proposalsClient = createFakeProposalsClient();
      proposalsClient.listWaiting.mockResolvedValue([sampleProposal({ connectionId: 'c1' })]);
      const heldOrdersClient = createFakeHeldOrdersClient();
      heldOrdersClient.list.mockResolvedValue([sampleHeldOrder({ connectionId: 'c2' })]);
      const refused = new ApiError(429, 'TOO_MANY_REQUESTS', 'x');
      if (failing === 'proposals') proposalsClient.listWaiting.mockRejectedValue(refused);
      else heldOrdersClient.list.mockRejectedValue(refused);
      renderProbe({ user: verified, proposalsClient, heldOrdersClient });

      await waitFor(() => expect(heldOrdersClient.list).toHaveBeenCalledTimes(1));
      await settle();

      expect(count()).toBe('0');
      expect(screen.getByTestId('proposal-ids')).toHaveTextContent('');
      expect(screen.getByTestId('held-ids')).toHaveTextContent('');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );

  it('tries again at the next page after a failed read', async () => {
    const heldOrdersClient = createFakeHeldOrdersClient();
    heldOrdersClient.list.mockRejectedValueOnce(new ApiError(429, 'TOO_MANY_REQUESTS', 'x'));
    heldOrdersClient.list.mockResolvedValue([sampleHeldOrder()]);
    renderProbe({ user: verified, heldOrdersClient });
    await waitFor(() => expect(heldOrdersClient.list).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByRole('button', { name: 'go' }));

    await waitFor(() => expect(count()).toBe('1'));
  });

  it('is not a live region: a number that changes is never announced', async () => {
    const heldOrdersClient = createFakeHeldOrdersClient();
    heldOrdersClient.list.mockResolvedValue([sampleHeldOrder()]);
    renderProbe({ user: verified, heldOrdersClient });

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
    await settle();

    expect(count()).toBe('0');
  });
});
