import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Logger } from '../../../platform/logger.js';
import { seedUser } from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { MailOutboxModel } from '../../mail-outbox/outbox.model.js';
import { UserModel } from '../../users/user.model.js';
import { createSupportNotifier } from './support-notifier.js';

useMemoryMongo();
afterEach(() => vi.restoreAllMocks());

const fakeLogger = () => {
  const error = vi.fn();
  return { logger: { error } as unknown as Logger, error };
};

const T0 = new Date('2026-12-09T10:00:00Z');

const admin = (overrides: Record<string, unknown> = {}) =>
  seedUser({ role: 'admin', emailVerified: true, ...overrides });

describe('the notifier of the inbox', () => {
  it('queues one mail for each active, verified admin - and none for anyone else', async () => {
    const { logger } = fakeLogger();
    const first = await admin();
    const second = await admin();
    await admin({ emailVerified: false });
    await admin({ status: 'suspended' });
    await seedUser({ role: 'user', emailVerified: true });

    await createSupportNotifier({ logger }).waiting(T0);

    const rows = await MailOutboxModel.find({ kind: 'contact_waiting' }).lean();
    expect(rows.map((row) => String(row.userId)).sort()).toEqual(
      [String(first._id), String(second._id)].sort(),
    );
    for (const row of rows) {
      expect(row).toMatchObject({ status: 'queued', attempts: 0, occurredAt: T0 });
      // The row points at the admin and names no message, no sender and no text.
      expect(String(row.subjectId)).toBe(String(row.userId));
    }
  });

  it('does nothing, and says nothing, when there is no admin to tell', async () => {
    const { logger, error } = fakeLogger();
    await seedUser({ role: 'user', emailVerified: true });

    await expect(createSupportNotifier({ logger }).waiting(T0)).resolves.toBeUndefined();

    expect(await MailOutboxModel.countDocuments({})).toBe(0);
    expect(error).not.toHaveBeenCalled();
  });

  it('a second message in the same hour adds no mail and no line in the log; the next hour adds one', async () => {
    const { logger, error } = fakeLogger();
    await admin();
    const notifier = createSupportNotifier({ logger });

    await notifier.waiting(T0);
    await notifier.waiting(new Date(T0.getTime() + 59 * 60_000));
    expect(await MailOutboxModel.countDocuments({})).toBe(1);

    await notifier.waiting(new Date(T0.getTime() + 60 * 60_000));
    expect(await MailOutboxModel.countDocuments({})).toBe(2);
    expect(error).not.toHaveBeenCalled();
  });

  it('never rejects: a lookup that fails is logged by the name of the error, with nothing of the address', async () => {
    const { logger, error } = fakeLogger();
    vi.spyOn(UserModel, 'find').mockImplementation(() => {
      throw Object.assign(new Error('down: owner@example.com'), { name: 'MongoNetworkError' });
    });

    await expect(createSupportNotifier({ logger }).waiting(T0)).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(error.mock.calls)).toContain('MongoNetworkError');
    expect(JSON.stringify(error.mock.calls)).not.toContain('owner@example.com');
  });

  it('never rejects: a write that fails is logged and the message stays', async () => {
    const { logger, error } = fakeLogger();
    await admin();
    vi.spyOn(MailOutboxModel, 'insertMany').mockRejectedValue(
      Object.assign(new Error('write failed'), { name: 'MongoNetworkError' }),
    );

    await expect(createSupportNotifier({ logger }).waiting(T0)).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledTimes(1);
  });
});
