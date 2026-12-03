import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { useMemoryMongo } from '../../test/helpers.js';
import { claimDueMail } from './claim-due-mail.js';
import { MAIL_LEASE_MS } from './outbox.constants.js';
import { MailOutboxModel } from './outbox.model.js';

useMemoryMongo();

const NOW = new Date('2026-12-03T10:00:00Z');

/** A waiting mail, due at `dueAt`. */
const mail = (dueAt: Date, overrides: Record<string, unknown> = {}) =>
  MailOutboxModel.create({
    kind: 'strategy_reactivated',
    userId: new Types.ObjectId(),
    key: `k-${new Types.ObjectId().toString()}`,
    subjectId: new Types.ObjectId(),
    strategyName: 'BTC daily',
    occurredAt: NOW,
    nextAttemptAt: dueAt,
    ...overrides,
  });

describe('claimDueMail', () => {
  it('takes a mail that is due, counts the try, and holds it for the length of a lease', async () => {
    const waiting = await mail(NOW);

    const taken = await claimDueMail(NOW);

    expect(taken?._id).toEqual(waiting._id);
    expect(taken?.attempts).toBe(1);
    expect(taken?.leaseUntil).toEqual(new Date(NOW.getTime() + MAIL_LEASE_MS));
  });

  it('takes nothing when nothing is due yet', async () => {
    await mail(new Date(NOW.getTime() + 1_000));

    expect(await claimDueMail(NOW)).toBeNull();
  });

  it('takes the mail that has waited the longest first', async () => {
    const newer = await mail(new Date(NOW.getTime() - 1_000));
    const older = await mail(new Date(NOW.getTime() - 60_000));

    expect((await claimDueMail(NOW))?._id).toEqual(older._id);
    expect((await claimDueMail(NOW))?._id).toEqual(newer._id);
    expect(await claimDueMail(NOW)).toBeNull();
  });

  it('hands one mail to one of two workers that ask at once', async () => {
    await mail(NOW);

    const taken = await Promise.all([claimDueMail(NOW), claimDueMail(NOW)]);

    expect(taken.filter((claimed) => claimed !== null)).toHaveLength(1);
  });

  it('leaves a mail alone while its lease holds, and gives it to the next worker when the lease has run out', async () => {
    await mail(NOW);
    await claimDueMail(NOW);

    expect(await claimDueMail(new Date(NOW.getTime() + MAIL_LEASE_MS - 1))).toBeNull();
    const again = await claimDueMail(new Date(NOW.getTime() + MAIL_LEASE_MS));
    expect(again?.attempts).toBe(2);
  });

  it('never takes a mail that was sent or given up', async () => {
    await mail(NOW, { status: 'sent', doneAt: NOW });
    await mail(NOW, { status: 'given_up', doneAt: NOW });

    expect(await claimDueMail(NOW)).toBeNull();
  });
});
