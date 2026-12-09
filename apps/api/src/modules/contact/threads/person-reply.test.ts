import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../audit/audit.service.js';
import { seedUser } from '../../../test/engine-fixtures.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { UserModel } from '../../users/user.model.js';
import { ContactMessageModel } from '../contact-message.model.js';
import { ContactReplyModel } from '../contact-reply.model.js';
import type { SupportNotifier } from '../notify/support-notifier.js';
import { writePersonReply } from './person-reply.js';

useMemoryMongo();

const NOW = new Date('2026-12-09T10:00:00Z');
const META = { ip: '127.0.0.1', userAgent: 'test' };

const setup = async (overrides: Record<string, unknown> = {}) => {
  const person = await seedUser({ emailVerified: true });
  const message = await ContactMessageModel.create({
    userId: person._id,
    topic: 'account',
    message: 'ההודעה הראשונה',
    activityAt: new Date(NOW.getTime() - 60_000),
    ...overrides,
  });
  const waiting = vi.fn(async () => undefined);
  const notifier: SupportNotifier = { waiting };
  const audit = { record: vi.fn() } as unknown as AuditService;
  const reply = (text = 'התשובה שלי', userId: string = String(person._id)) =>
    writePersonReply({ audit, notifier, now: () => NOW }, userId, String(message._id), text, META);
  return { person, message, waiting, reply };
};

describe('the admins are told when a reply gives the turn to the support', () => {
  it('after the support answered: told once, with the moment of the reply', async () => {
    const { reply, waiting } = await setup({ lastReplyBy: 'support' });

    await reply();

    const stored = await ContactReplyModel.findOne({}).lean();
    expect(waiting).toHaveBeenCalledTimes(1);
    expect(waiting).toHaveBeenCalledWith(stored?.createdAt);
  });

  it('when a handled conversation is opened again: told, even if the last word was the person’s', async () => {
    const { reply, waiting } = await setup({ state: 'handled', lastReplyBy: 'person' });

    const result = await reply();

    expect(result.reopened).toBe(true);
    expect(waiting).toHaveBeenCalledTimes(1);
  });

  it('a second reply in a row, or a reply to the first message alone: nobody is told again', async () => {
    const { reply, waiting } = await setup({ lastReplyBy: 'person' });
    await reply('השנייה');
    expect(waiting).not.toHaveBeenCalled();

    const fresh = await setup();
    await fresh.reply('תוספת להודעה הראשונה');
    expect(fresh.waiting).not.toHaveBeenCalled();
  });

  it('a reply that is refused tells nobody: a text shaped like a key, another person’s conversation', async () => {
    const { reply, waiting } = await setup({ lastReplyBy: 'support' });
    const stranger = await seedUser({ emailVerified: true });

    await expect(reply(`המפתח שלי ${'a1'.repeat(32)}`)).rejects.toBeDefined();
    await expect(reply('שלום', String(stranger._id))).rejects.toBeDefined();

    expect(waiting).not.toHaveBeenCalled();
  });

  it('a reply taken back because the account went meanwhile tells nobody', async () => {
    const { person, reply, waiting } = await setup({ lastReplyBy: 'support' });
    await UserModel.updateOne({ _id: person._id }, { status: 'closing' });

    await expect(reply()).rejects.toBeDefined();

    expect(waiting).not.toHaveBeenCalled();
    expect(await ContactReplyModel.countDocuments({})).toBe(0);
  });

  it('a conversation that does not exist tells nobody', async () => {
    const { message, reply, waiting } = await setup({ lastReplyBy: 'support' });
    await ContactMessageModel.deleteOne({ _id: message._id });

    await expect(reply()).rejects.toBeDefined();

    expect(waiting).not.toHaveBeenCalled();
  });
});
