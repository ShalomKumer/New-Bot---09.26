import { describe, expect, it, vi } from 'vitest';
import { createTestEnv, createTestLogger } from '../../../test/helpers.js';
import { createOutsidePing } from './outside-ping.js';

const logger = createTestLogger(createTestEnv());
const URL_SECRET = 'https://monitor.example.test/ping/secret-part';

const scene = (answer: () => Promise<Response>, url: string | null = URL_SECRET) => {
  let at = 0;
  const fetchFn = vi.fn<typeof fetch>(() => answer());
  const ping = createOutsidePing({
    url: url ?? undefined,
    logger,
    now: () => new Date(at),
    fetchFn,
  });
  return {
    ping,
    fetchFn,
    pass: (ms: number) => {
      at += ms;
    },
  };
};

const ok = () => Promise.resolve(new Response('OK'));

describe('the sign of life to the outside monitor', () => {
  it('asks for nothing when no address is set', async () => {
    const s = scene(ok, null);
    await s.ping();
    expect(s.fetchFn).not.toHaveBeenCalled();
  });

  it('asks the address once in five minutes, follows no redirect and gives up in time', async () => {
    const s = scene(ok);

    await s.ping();
    s.pass(5 * 60_000 - 1);
    await s.ping();
    expect(s.fetchFn).toHaveBeenCalledTimes(1);

    s.pass(1);
    await s.ping();
    expect(s.fetchFn).toHaveBeenCalledTimes(2);

    const [url, init] = s.fetchFn.mock.calls[0]!;
    expect(url).toBe(URL_SECRET);
    expect(init?.redirect).toBe('error');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ['it is refused', () => Promise.resolve(new Response('no', { status: 500 }))],
    ['it cannot be reached', () => Promise.reject(new Error(`fetch failed: ${URL_SECRET}`))],
  ])('never rejects when %s, tries again next time and logs no address', async (_case, answer) => {
    const warned = vi.spyOn(logger, 'warn');
    const s = scene(answer);

    await expect(s.ping()).resolves.toBeUndefined();
    await s.ping();

    expect(s.fetchFn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warned.mock.calls)).not.toContain('monitor.example');
    warned.mockRestore();
  });
});
