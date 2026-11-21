import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createFakeAuthClient, sampleUser } from '../test/fakeAuthClient.js';
import { createFakeThreadsClient } from '../test/fakeThreadsClient.js';
import { renderApp } from '../test/render.js';
import { useUnreadCount } from './UnreadCountContext.js';

// What the bar's number does when answers arrive out of order, and when it is asked again by hand.

const Probe = () => {
  const { count, kind, refresh } = useUnreadCount();
  return (
    <>
      <p data-testid="count">{String(count)}</p>
      <p data-testid="kind">{kind}</p>
      <button type="button" onClick={refresh}>
        refresh
      </button>
    </>
  );
};

const signedIn = () => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  return client;
};

/** A promise that a test settles when it chooses. */
const deferred = <T,>() => {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((ok, no) => {
    resolve = ok;
    reject = no;
  });
  return { promise, resolve, reject };
};

describe('the number in the bar', () => {
  it('keeps the answer of the last request: a slow answer of an earlier one cannot overwrite it', async () => {
    const slow = deferred<number>();
    const newCount = [slow.promise, Promise.resolve(0)];
    const threadsClient = createFakeThreadsClient({
      newCount: () => newCount.shift() ?? Promise.resolve(0),
    });
    renderApp(<Probe />, { client: signedIn(), threadsClient });
    await waitFor(() => expect(threadsClient.newCount).toHaveBeenCalledTimes(1));

    // The person reads a conversation: the number is asked again, and that answer (0) comes first.
    await userEvent.click(screen.getByRole('button', { name: 'refresh' }));
    await waitFor(() => expect(threadsClient.newCount).toHaveBeenCalledTimes(2));
    threadsClient.newCount.mockResolvedValue(0);
    await act(async () => {
      slow.resolve(5);
      await slow.promise;
    });

    expect(screen.getByTestId('count')).toHaveTextContent('0');
  });

  it('shows the number once it is read, and the person’s kind of number', async () => {
    renderApp(<Probe />, {
      client: signedIn(),
      threadsClient: createFakeThreadsClient({ newCount: () => Promise.resolve(4) }),
    });

    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('4'));
    expect(screen.getByTestId('kind')).toHaveTextContent('person');
  });

  it('asks again on `refresh`, and takes the new number', async () => {
    const answers = [3, 1];
    const threadsClient = createFakeThreadsClient({
      newCount: () => Promise.resolve(answers.shift() ?? 0),
    });
    renderApp(<Probe />, { client: signedIn(), threadsClient });
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('3'));

    await userEvent.click(screen.getByRole('button', { name: 'refresh' }));

    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('1'));
  });

  it('drops the number when the next read fails: a count that may be stale is not shown', async () => {
    const failing = deferred<number>();
    const queue = [Promise.resolve(2), failing.promise];
    const threadsClient = createFakeThreadsClient({
      newCount: () => queue.shift() ?? Promise.resolve(0),
    });
    renderApp(<Probe />, { client: signedIn(), threadsClient });
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('2'));

    await userEvent.click(screen.getByRole('button', { name: 'refresh' }));
    await act(async () => {
      failing.reject(new Error('offline'));
      await failing.promise.catch(() => undefined);
    });

    expect(screen.getByTestId('count')).toHaveTextContent('0');
  });

  it('asks nothing for a visitor, and shows 0', async () => {
    const threadsClient = createFakeThreadsClient({ newCount: () => Promise.resolve(9) });
    const client = createFakeAuthClient();
    renderApp(<Probe />, { client, threadsClient });

    await waitFor(() => expect(client.me).toHaveBeenCalled());
    expect(threadsClient.newCount).not.toHaveBeenCalled();
    expect(screen.getByTestId('count')).toHaveTextContent('0');
  });

  it('is the operator’s kind of number for an admin with two-factor', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ emailVerified: true, role: 'admin', twoFactorEnabled: true }),
    );
    renderApp(<Probe />, { client });

    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('operator'));
  });
});
