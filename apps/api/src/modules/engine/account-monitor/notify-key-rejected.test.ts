import { beforeEach, describe, expect, it } from 'vitest';
import { ConnectionModel, UserModel } from '../../../platform/db/models.js';
import { createLetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { createMemoryMailer, type Mailer } from '../../../platform/mail/mailer.js';
import { seedBot, seedStrategy, seedUser } from '../../../test/engine-fixtures.js';
import { createEngineHarness } from '../../../test/engine-scene.js';
import { useMemoryMongo } from '../../../test/helpers.js';
import { createKeyRejectedNotice } from './notify-key-rejected.js';

useMemoryMongo();

const { lines, logger, now, reset } = createEngineHarness();
beforeEach(reset);

const setup = (provider: Mailer = createMemoryMailer(), webAppUrl = 'https://site.example/') => ({
  notice: createKeyRejectedNotice({
    logger,
    mailer: createLetterMailer({ mailer: provider, webAppUrl }),
    webAppUrl,
    now,
  }),
});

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
  it('mails the owner, and only the owner, with the strategy and the sub-account named and a link to the bots page of this site', async () => {
    const memory = createMemoryMailer();
    const { notice } = setup(memory);
    const { bot, user } = await aBot();

    await notice(bot._id);

    expect(memory.sent).toHaveLength(1);
    const [mail] = memory.sent;
    expect(mail?.to).toBe(user.email);
    expect(mail?.text).toContain('ETH שבועי');
    expect(mail?.text).toContain('משני 7');
    // The trailing slash of the site's address does not double: one slash before the page.
    expect(mail?.text).toContain('https://site.example/bots');
    expect(mail?.text).not.toContain('//bots');
  });

  it.each([
    ['suspended', { status: 'suspended' }],
    ['closing', { status: 'closing' }],
  ])('sends nothing to an owner whose account is %s', async (_name, status) => {
    const memory = createMemoryMailer();
    const { notice } = setup(memory);
    const { bot, user } = await aBot();
    await UserModel.updateOne({ _id: user._id }, status);

    await notice(bot._id);

    expect(memory.sent).toEqual([]);
  });

  it('sends nothing for a bot that is gone, or whose strategy is gone', async () => {
    const memory = createMemoryMailer();
    const { notice } = setup(memory);
    const gone = await aBot();
    await ConnectionModel.deleteOne({ _id: gone.bot._id });
    const orphan = await aBot();
    await orphan.strategy.deleteOne();

    await notice(gone.bot._id);
    await notice(orphan.bot._id);

    expect(memory.sent).toEqual([]);
    expect(lines).toEqual([]);
  });

  it('never rejects when the mail provider fails, and logs the kind of failure but not the address a provider’s error may quote', async () => {
    const failing: Mailer = {
      send: () => Promise.reject(new TypeError('550 rejected: owner@example.com')),
    };
    const { notice } = setup(failing);
    const { bot, user } = await aBot();

    await expect(notice(bot._id)).resolves.toBeUndefined();

    const logged = lines.join(' ');
    expect(logged).toContain('The mail about a bot stopped for its key could not be sent');
    expect(logged).toContain('TypeError');
    expect(logged).not.toContain(user.email);
    expect(logged).not.toContain('550');
  });
});
