import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { useMemoryMongo } from '../../../../test/helpers.js';
import { HEAVY_LOOKS_PER_HOUR } from '../../../admin-looks/admin-looks.constants.js';
import { AuditLogModel } from '../../../audit/audit-log.model.js';
import { observeHeavyLooks } from './heavy-looks.js';

useMemoryMongo();

const MINUTE = 60_000;
const NOW = new Date('2027-01-10T12:00:00Z');
const ago = (ms: number): Date => new Date(NOW.getTime() - ms);

/** `count` entries of the security log written by one account, all at one moment. */
const seed = async (
  actor: Types.ObjectId | null,
  action: string,
  count: number,
  at: Date = ago(MINUTE),
  outcome: 'success' | 'failure' = 'success',
): Promise<void> => {
  await AuditLogModel.insertMany(
    Array.from({ length: count }, () => ({
      ...(actor === null ? {} : { actorUserId: actor }),
      action,
      outcome,
      createdAt: at,
    })),
  );
};

describe('the admin looks that are too many for an hour', () => {
  it('finds nothing in an empty log', async () => {
    expect(await observeHeavyLooks(NOW)).toEqual([]);
  });

  it('is quiet at exactly the number the site expects, and a problem one look above it, with the count', async () => {
    const admin = new Types.ObjectId();
    await seed(admin, 'admin.users_list', HEAVY_LOOKS_PER_HOUR);
    expect(await observeHeavyLooks(NOW)).toEqual([]);
    await seed(admin, 'admin.user_view', 1);
    expect(await observeHeavyLooks(NOW)).toEqual([
      { kind: 'admin_looks_heavy', count: HEAVY_LOOKS_PER_HOUR + 1 },
    ]);
  });

  it('counts each account on its own: two accounts under the limit are not one over it', async () => {
    await seed(new Types.ObjectId(), 'admin.users_list', 40);
    await seed(new Types.ObjectId(), 'admin.users_list', 40);
    expect(await observeHeavyLooks(NOW)).toEqual([]);
  });

  it('reports the busiest account when two are busy', async () => {
    await seed(new Types.ObjectId(), 'admin.users_list', 70);
    await seed(new Types.ObjectId(), 'admin.messages_list', 90);
    expect(await observeHeavyLooks(NOW)).toEqual([{ kind: 'admin_looks_heavy', count: 90 }]);
  });

  it('counts every kind of look at people: the list, a person, their numbers, the log, the inbox and a conversation', async () => {
    const admin = new Types.ObjectId();
    for (const action of [
      'admin.users_list',
      'admin.user_view',
      'admin.bot_numbers',
      'admin.audit_list',
      'admin.messages_list',
      'admin.message_view',
    ]) {
      await seed(admin, action, 11);
    }
    // 66 looks of six kinds.
    expect(await observeHeavyLooks(NOW)).toEqual([{ kind: 'admin_looks_heavy', count: 66 }]);
  });

  it('does not count the consents report (counts only), the support’s writes, or what an admin did that is not a look', async () => {
    const admin = new Types.ObjectId();
    await seed(admin, 'admin.consents_report', 200);
    await seed(admin, 'admin.message_replied', 200);
    await seed(admin, 'admin.message_handled', 200);
    await seed(admin, 'auth.login', 200);
    expect(await observeHeavyLooks(NOW)).toEqual([]);
  });

  it('counts failed looks too: a run of misses on ids is what a walk through the accounts looks like', async () => {
    await seed(new Types.ObjectId(), 'admin.user_view', 61, ago(MINUTE), 'failure');
    expect(await observeHeavyLooks(NOW)).toEqual([{ kind: 'admin_looks_heavy', count: 61 }]);
  });

  it('counts only the last hour: a look 61 minutes ago is out, one 59 minutes ago is in', async () => {
    const admin = new Types.ObjectId();
    await seed(admin, 'admin.users_list', 100, ago(61 * MINUTE));
    expect(await observeHeavyLooks(NOW)).toEqual([]);
    await seed(admin, 'admin.users_list', 61, ago(59 * MINUTE));
    expect(await observeHeavyLooks(NOW)).toEqual([{ kind: 'admin_looks_heavy', count: 61 }]);
  });

  it('leaves a look of exactly 60 minutes ago out of the hour', async () => {
    const admin = new Types.ObjectId();
    await seed(admin, 'admin.users_list', 100, ago(60 * MINUTE));
    expect(await observeHeavyLooks(NOW)).toEqual([]);
  });

  it('ends by itself: the same looks an hour later are no problem', async () => {
    const admin = new Types.ObjectId();
    await seed(admin, 'admin.users_list', 80);
    expect(await observeHeavyLooks(NOW)).toHaveLength(1);
    expect(await observeHeavyLooks(new Date(NOW.getTime() + 61 * MINUTE))).toEqual([]);
  });

  it('does not count an entry that has no account behind it', async () => {
    await seed(null, 'admin.users_list', 100);
    expect(await observeHeavyLooks(NOW)).toEqual([]);
  });
});
