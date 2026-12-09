import { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Logger } from '../../platform/logger.js';
import { useMemoryMongo } from '../../test/helpers.js';
import { enqueueMail, enqueueMails } from './enqueue-mail.js';
import type { MailKind, MailRequest } from './outbox-kinds.js';
import { MailOutboxModel } from './outbox.model.js';
import { MAIL_KEPT_MS } from './outbox.constants.js';

useMemoryMongo();
afterEach(() => vi.restoreAllMocks());

const fakeLogger = () => {
  const error = vi.fn();
  return { logger: { error } as unknown as Logger, error };
};

const T0 = new Date('2026-12-03T10:00:00Z');
const T1 = new Date('2026-12-03T11:00:00Z');
const user = new Types.ObjectId();
const subject = new Types.ObjectId();

/** One request of each kind, for the same person and the same subject, at a given moment of the event. */
const requestsAt = (occurredAt: Date): Record<string, MailRequest> => ({
  key_rejected: { kind: 'key_rejected', userId: user, connectionId: subject, occurredAt },
  strategy_deactivated: {
    kind: 'strategy_deactivated',
    userId: user,
    strategyId: subject,
    strategyName: 'BTC daily',
    occurredAt,
  },
  strategy_reactivated: {
    kind: 'strategy_reactivated',
    userId: user,
    strategyId: subject,
    strategyName: 'BTC daily',
    occurredAt,
  },
  alert_refused: {
    kind: 'alert_refused',
    userId: user,
    strategyId: subject,
    strategyName: 'BTC daily',
    reason: 'wrong_secret',
    occurredAt,
  },
  order_held: {
    kind: 'order_held',
    userId: user,
    orderId: subject,
    reason: 'too_old',
    occurredAt,
  },
  contact_waiting: { kind: 'contact_waiting', userId: user, occurredAt },
});

describe('enqueueMail', () => {
  it.each(Object.keys(requestsAt(T0)) as MailKind[])(
    '%s: the same event twice is one mail, and two events are two',
    async (kind) => {
      const { logger } = fakeLogger();

      expect(await enqueueMail(requestsAt(T0)[kind]!, { logger })).toBe('queued');
      expect(await enqueueMail(requestsAt(T0)[kind]!, { logger })).toBe('duplicate');
      expect(await MailOutboxModel.countDocuments({ kind })).toBe(1);

      expect(await enqueueMail(requestsAt(T1)[kind]!, { logger })).toBe('queued');
      expect(await MailOutboxModel.countDocuments({ kind })).toBe(2);
    },
  );

  it('a failed buy is final: its order alone names it, however late the second ask comes', async () => {
    const { logger } = fakeLogger();
    const buy = (occurredAt: Date): MailRequest => ({
      kind: 'buy_failed_no_funds',
      userId: user,
      orderId: subject,
      occurredAt,
    });

    expect(await enqueueMail(buy(T0), { logger })).toBe('queued');
    expect(await enqueueMail(buy(T1), { logger })).toBe('duplicate');
    expect(await MailOutboxModel.countDocuments({})).toBe(1);
  });

  it('an order that ended unconfirmed is final: its order alone names the mail, whatever the moment or the reason of the second ask', async () => {
    const { logger } = fakeLogger();
    const unconfirmed = (
      occurredAt: Date,
      reason: 'possible_trade' | 'could_not_ask',
    ): MailRequest => ({
      kind: 'order_unconfirmed',
      userId: user,
      orderId: subject,
      reason,
      occurredAt,
    });

    expect(await enqueueMail(unconfirmed(T0, 'possible_trade'), { logger })).toBe('queued');
    expect(await enqueueMail(unconfirmed(T1, 'could_not_ask'), { logger })).toBe('duplicate');
    expect(await MailOutboxModel.find({}).lean()).toMatchObject([
      { kind: 'order_unconfirmed', reason: 'possible_trade', subjectId: subject, occurredAt: T0 },
    ]);
  });

  it('the inbox mail is limited by the clock hour: one per admin in it, another admin is another mail, the next hour is a new one', async () => {
    const { logger } = fakeLogger();
    const at = (time: string): Date => new Date(`2026-12-03T${time}Z`);
    const mail = (userId: Types.ObjectId, time: string): MailRequest => ({
      kind: 'contact_waiting',
      userId,
      occurredAt: at(time),
    });
    const other = new Types.ObjectId();

    expect(await enqueueMail(mail(user, '10:00:00'), { logger })).toBe('queued');
    expect(await enqueueMail(mail(user, '10:59:59'), { logger })).toBe('duplicate');
    expect(await enqueueMail(mail(other, '10:30:00'), { logger })).toBe('queued');
    expect(await enqueueMail(mail(user, '11:00:00'), { logger })).toBe('queued');
    // Two minutes apart across the hour are still two mails: the window is the clock's hour, not a sliding one.
    expect(await MailOutboxModel.countDocuments({ kind: 'contact_waiting' })).toBe(3);
    // The row points at the admin, never at a message.
    expect(await MailOutboxModel.countDocuments({ kind: 'contact_waiting', subjectId: user })).toBe(
      2,
    );
  });

  it('one subject for two people is two mails: the key names the person too', async () => {
    const { logger } = fakeLogger();
    const request = requestsAt(T0)['strategy_deactivated']!;

    await enqueueMail(request, { logger });
    await enqueueMail({ ...request, userId: new Types.ObjectId() } as MailRequest, { logger });

    expect(await MailOutboxModel.countDocuments({})).toBe(2);
  });

  it('writes a mail that is due at once, with nothing tried, and the moment of the EVENT', async () => {
    const { logger } = fakeLogger();
    const now = new Date('2026-12-03T10:05:00Z');

    await enqueueMail(requestsAt(T0)['order_held']!, { logger, now: () => now });

    const row = await MailOutboxModel.findOne({}).lean();
    expect(row).toMatchObject({
      kind: 'order_held',
      status: 'queued',
      attempts: 0,
      reason: 'too_old',
      occurredAt: T0,
      nextAttemptAt: now,
    });
    expect(row?.doneAt).toBeUndefined();
    expect(row?.leaseUntil).toBeUndefined();
  });

  it('holds no address and no word of a person: only ids, our own words and times', async () => {
    const { logger } = fakeLogger();
    await enqueueMail(requestsAt(T0)['key_rejected']!, { logger });

    const raw = await MailOutboxModel.collection.findOne({});

    expect(Object.keys(raw ?? {}).sort()).toEqual(
      [
        '__v',
        '_id',
        'attempts',
        'createdAt',
        'key',
        'kind',
        'nextAttemptAt',
        'occurredAt',
        'status',
        'subjectId',
        'updatedAt',
        'userId',
      ].sort(),
    );
    expect(JSON.stringify(raw)).not.toMatch(/@/);
  });

  it('never rejects: a write that fails is logged by the kind of mail and the name of the error, and the step goes on', async () => {
    const { logger, error } = fakeLogger();
    vi.spyOn(MailOutboxModel, 'create').mockRejectedValue(
      Object.assign(new Error('write failed for mary@example.com'), { name: 'MongoNetworkError' }),
    );

    await expect(enqueueMail(requestsAt(T0)['key_rejected']!, { logger })).resolves.toBe('failed');

    expect(error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(error.mock.calls)).toContain('MongoNetworkError');
    expect(JSON.stringify(error.mock.calls)).not.toContain('mary@example.com');
  });
});

describe('enqueueMails', () => {
  it('writes the mails of one event in one go, and a row that was already there is no failure', async () => {
    const { logger, error } = fakeLogger();
    const people = [new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId()];
    const requests = people.map((userId): MailRequest => ({
      kind: 'strategy_deactivated',
      userId,
      strategyId: subject,
      strategyName: 'BTC daily',
      occurredAt: T0,
    }));
    await enqueueMail(requests[1]!, { logger });

    const written = await enqueueMails(requests, { logger });

    expect(written).toBe(2);
    expect(await MailOutboxModel.countDocuments({})).toBe(3);
    expect(error).not.toHaveBeenCalled();
  });

  it('does nothing for an empty list', async () => {
    const { logger } = fakeLogger();

    expect(await enqueueMails([], { logger })).toBe(0);
  });

  it('never rejects: a failed write is logged by the name of the error', async () => {
    const { logger, error } = fakeLogger();
    vi.spyOn(MailOutboxModel, 'insertMany').mockRejectedValue(
      Object.assign(new Error('boom mary@example.com'), { name: 'MongoNetworkError' }),
    );

    await expect(enqueueMails([requestsAt(T0)['strategy_deactivated']!], { logger })).resolves.toBe(
      0,
    );

    expect(JSON.stringify(error.mock.calls)).toContain('MongoNetworkError');
    expect(JSON.stringify(error.mock.calls)).not.toContain('mary@example.com');
  });
});

describe('the collection', () => {
  it('a finished row expires a week after `doneAt`, and only a finished row has one', () => {
    const ttl = MailOutboxModel.schema
      .indexes()
      .find(([fields]) => Object.keys(fields).join() === 'doneAt');

    expect(ttl?.[1]).toMatchObject({ expireAfterSeconds: MAIL_KEPT_MS / 1000 });
  });
});
