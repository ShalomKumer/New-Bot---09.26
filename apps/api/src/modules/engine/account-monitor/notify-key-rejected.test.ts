import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionModel, UserModel } from '../../../platform/db/models.js';
import { createLetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { createMemoryMailer } from '../../../platform/mail/mailer.js';
import { seedBot, seedStrategy, seedUser } from '../../../test/engine-fixtures.js';
import { createEngineHarness, T0 } from '../../../test/engine-scene.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { drainOutbox } from '../../../test/outbox.js';
import { MailOutboxModel } from '../../mail-outbox/outbox.model.js';
import { sendDueMails } from '../../mail-outbox/send-due-mails.js';
import { createKeyRejectedNotice } from './notify-key-rejected.js';

useMemoryMongo();

const { lines, logger, reset } = createEngineHarness();
beforeEach(reset);
afterEach(() => vi.restoreAllMocks());

const notice = createKeyRejectedNotice({ logger });

const aBot = async (strategyOverrides: Record<string, unknown> = {}) => {
  const strategy = await seedStrategy({ name: 'ETH שבועי', ...strategyOverrides });
  const user = await seedUser({ displayName: 'דנה' });
  const bot = await seedBot({
    userId: user._id,
    strategyId: strategy._id,
    account: { label: 'משני 7' },
  });
  return { bot, user, strategy };
};

describe('createKeyRejectedNotice', () => {
  it('puts the owner’s mail in the outbox, with the moment of the stop - and sends nothing itself', async () => {
    const { bot, user } = await aBot();

    await notice(bot._id, T0);

    const rows = await MailOutboxModel.find({}).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'key_rejected',
      status: 'queued',
      userId: user._id,
      subjectId: bot._id,
      occurredAt: T0,
    });
  });

  it('says the same event once: a second ask with the same moment is the same mail', async () => {
    const { bot } = await aBot();

    await notice(bot._id, T0);
    await notice(bot._id, T0);

    expect(await MailOutboxModel.countDocuments({})).toBe(1);
  });

  it('queues nothing for a bot that is gone', async () => {
    const { bot } = await aBot();
    await ConnectionModel.deleteOne({ _id: bot._id });

    await notice(bot._id, T0);

    expect(await MailOutboxModel.countDocuments({})).toBe(0);
  });

  it('the mail that is sent names the owner’s strategy and sub-account and links to the bots page of THIS site, whatever slash its address ends with', async () => {
    const memory = createMemoryMailer();
    const { bot, user } = await aBot();
    await notice(bot._id, new Date());

    await sendDueMails({
      mailer: createLetterMailer({ mailer: memory, webAppUrl: 'https://site.example/' }),
      logger,
      webAppUrl: 'https://site.example/',
      now: () => new Date(Date.now() + 1_000),
    });

    expect(memory.sent).toHaveLength(1);
    const [mail] = memory.sent;
    expect(mail?.to).toBe(user.email);
    expect(mail?.text).toContain('ETH שבועי');
    expect(mail?.text).toContain('משני 7');
    expect(mail?.text).toContain('https://site.example/bots');
    expect(mail?.text).not.toContain('//bots');
  });

  it.each([
    ['suspended', { status: 'suspended' }],
    ['closing', { status: 'closing' }],
  ])(
    'sends nothing to an owner whose account is %s, and keeps no row of it',
    async (_name, status) => {
      const memory = createMemoryMailer();
      const { bot, user } = await aBot();
      await notice(bot._id, new Date());
      await UserModel.updateOne({ _id: user._id }, status);

      await drainOutbox({ mailer: memory, now: () => new Date(Date.now() + 1_000) });

      expect(memory.sent).toEqual([]);
      expect(await MailOutboxModel.countDocuments({})).toBe(0);
    },
  );

  it('never rejects when the outbox cannot be written, and logs the kind of failure but not what the error may quote', async () => {
    const { bot } = await aBot();
    vi.spyOn(MailOutboxModel, 'create').mockRejectedValue(
      Object.assign(new Error('write refused for owner@example.com'), {
        name: 'MongoNetworkError',
      }),
    );

    await expect(notice(bot._id, T0)).resolves.toBeUndefined();

    const logged = lines.join(' ');
    expect(logged).toContain('A mail could not be put in the outbox');
    expect(logged).toContain('MongoNetworkError');
    expect(logged).not.toContain('owner@example.com');
  });
});
