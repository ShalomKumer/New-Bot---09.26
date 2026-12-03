import { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Logger } from '../../platform/logger.js';
import { createLetterMailer } from '../../platform/mail/letter/letter-mailer.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import { connectionAccountFixture, useMemoryMongo } from '../../test/helpers.js';
import { drainOutbox } from '../../test/outbox.js';
import { ConnectionModel } from '../connections/connection.model.js';
import { MailOutboxModel } from '../mail-outbox/outbox.model.js';
import { sendDueMails } from '../mail-outbox/send-due-mails.js';
import { UserModel } from '../users/user.model.js';
import { createBotNotifier } from './bot-notifier.js';

useMemoryMongo();
afterEach(() => vi.restoreAllMocks());

const fakeLogger = () => {
  const error = vi.fn();
  return { logger: { error } as unknown as Logger, error };
};

/** A moment just after the mails were queued: they are due, and not yet a day old. */
const later = () => new Date(Date.now() + 1_000);

/** The notifier only queues; the outbox is drained into a memory the way the worker would send it. */
const setup = () => {
  const mailer = createMemoryMailer();
  const { logger, error } = fakeLogger();
  const notifier = createBotNotifier({ logger });
  const send = () => drainOutbox({ mailer, now: later });
  return { mailer, error, notifier, send };
};

const createUser = (email: string, displayName = 'Shalom') =>
  UserModel.create({ email, displayName, passwordHash: 'not-a-real-hash' });

const connectUser = async (
  userId: Types.ObjectId,
  botId: Types.ObjectId,
  status: 'active' | 'paused' | 'disabled' = 'active',
) =>
  ConnectionModel.create({
    userId,
    botId,
    account: connectionAccountFixture(),
    status,
  });

describe('strategyDeactivated', () => {
  it('queues one mail for each connected user, and only for them - and sends nothing itself', async () => {
    const { mailer, notifier } = setup();
    const botId = new Types.ObjectId();
    const otherBotId = new Types.ObjectId();
    const alice = await createUser('alice@example.com', 'Alice');
    const bob = await createUser('bob@example.com', 'Bob');
    const carol = await createUser('carol@example.com', 'Carol');
    await createUser('nobody@example.com', 'Nobody');
    await connectUser(alice._id, botId);
    await connectUser(bob._id, botId);
    await connectUser(carol._id, otherBotId);

    await notifier.strategyDeactivated({ id: botId.toString(), name: 'BTC 1D · Strategy 1' });

    expect(mailer.sent).toEqual([]);
    const rows = await MailOutboxModel.find({}).lean();
    expect(rows.map((row) => row.userId.toString()).sort()).toEqual(
      [alice._id.toString(), bob._id.toString()].sort(),
    );
    expect(rows.every((row) => row.kind === 'strategy_deactivated')).toBe(true);
    expect(rows.every((row) => row.strategyName === 'BTC 1D · Strategy 1')).toBe(true);
    // The moment of the change is the same in every mail of it.
    expect(new Set(rows.map((row) => row.occurredAt.getTime())).size).toBe(1);
  });

  it('emails each connected user once, and only them, once the outbox is sent', async () => {
    const { mailer, notifier, send } = setup();
    const botId = new Types.ObjectId();
    const alice = await createUser('alice@example.com', 'Alice');
    const bob = await createUser('bob@example.com', 'Bob');
    await createUser('nobody@example.com', 'Nobody');
    await connectUser(alice._id, botId);
    await connectUser(bob._id, botId);

    await notifier.strategyDeactivated({ id: botId.toString(), name: 'BTC 1D · Strategy 1' });
    await send();

    expect(mailer.sent.map((mail) => mail.to).sort()).toEqual([
      'alice@example.com',
      'bob@example.com',
    ]);
  });

  it('queues the same switch-off once, however many times it is asked for it in the same moment', async () => {
    const { notifier } = setup();
    const botId = new Types.ObjectId();
    await connectUser((await createUser('alice@example.com'))._id, botId);
    const at = new Date('2026-12-03T10:00:00Z');
    vi.useFakeTimers({ now: at, toFake: ['Date'] });
    try {
      await notifier.strategyDeactivated({ id: botId.toString(), name: 'Strategy' });
      await notifier.strategyDeactivated({ id: botId.toString(), name: 'Strategy' });
    } finally {
      vi.useRealTimers();
    }

    expect(await MailOutboxModel.countDocuments({})).toBe(1);
  });

  it('addresses every email to one person, so no one sees anyone else', async () => {
    const { mailer, notifier, send } = setup();
    const botId = new Types.ObjectId();
    const alice = await createUser('alice@example.com');
    const bob = await createUser('bob@example.com');
    await connectUser(alice._id, botId);
    await connectUser(bob._id, botId);

    await notifier.strategyDeactivated({ id: botId.toString(), name: 'Strategy' });
    await send();

    expect(mailer.sent).toHaveLength(2);
    for (const mail of mailer.sent) {
      expect(mail.to).not.toContain(',');
      expect(mail.text).not.toMatch(/alice@|bob@/);
      expect(mail.html).not.toMatch(/alice@|bob@/);
    }
  });

  it('also reaches a user who paused their own bot - it could be resumed later expecting trades', async () => {
    const { mailer, notifier, send } = setup();
    const botId = new Types.ObjectId();
    const user = await createUser('alice@example.com');
    await connectUser(user._id, botId, 'paused');

    await notifier.strategyDeactivated({ id: botId.toString(), name: 'Strategy' });
    await send();

    expect(mailer.sent).toHaveLength(1);
  });

  it('says the strategy was switched off by an admin and sends no buy/sell signals', async () => {
    const { mailer, notifier, send } = setup();
    const botId = new Types.ObjectId();
    const user = await createUser('alice@example.com', 'Alice');
    await connectUser(user._id, botId);

    await notifier.strategyDeactivated({ id: botId.toString(), name: 'BTC 1D · Strategy 1' });
    await send();

    const [mail] = mailer.sent;
    expect(mail?.subject).toBe('האסטרטגיה "BTC 1D · Strategy 1" הושבתה על ידי מנהל');
    expect(mail?.text).toContain('שלום Alice,');
    expect(mail?.text).toContain('הושבתה על ידי מנהל האתר ואינה פעילה יותר');
    expect(mail?.text).toContain('לא שולחת אותות קנייה ומכירה');
    expect(mail?.text).toContain('הבוט שלך עליה הופסק אוטומטית');
    expect(mail?.text).toContain('http://localhost:5173/bots');
  });

  it('warns that from now on the site no longer trades for them and the sub-account is theirs to manage', async () => {
    const { mailer, notifier, send } = setup();
    const botId = new Types.ObjectId();
    await connectUser((await createUser('alice@example.com'))._id, botId);

    await notifier.strategyDeactivated({ id: botId.toString(), name: 'Strategy' });
    await send();

    const [mail] = mailer.sent;
    for (const body of [mail?.text, mail?.html]) {
      expect(body).toContain('האתר לא יבצע עבורך כניסות ויציאות מפוזיציות');
      expect(body).toContain('הוא באחריותך');
    }
  });

  it('links to our own web app, whatever WEB_APP_URL ends with', async () => {
    const mailer = createMemoryMailer();
    const { logger } = fakeLogger();
    const notifier = createBotNotifier({ logger });
    const botId = new Types.ObjectId();
    await connectUser((await createUser('alice@example.com'))._id, botId);

    await notifier.strategyDeactivated({ id: botId.toString(), name: 'Strategy' });
    await sendDueMails({
      mailer: createLetterMailer({ mailer, webAppUrl: 'http://localhost:5173/' }),
      logger,
      webAppUrl: 'http://localhost:5173/',
      now: later,
    });

    expect(mailer.sent[0]?.text).toContain('http://localhost:5173/bots');
    expect(mailer.sent[0]?.text).not.toContain('//bots');
  });

  it('never turns a strategy or display name into markup or an extra header line', async () => {
    const { mailer, notifier, send } = setup();
    const botId = new Types.ObjectId();
    const user = await createUser('alice@example.com', '<img src=x onerror=alert(1)>');
    await connectUser(user._id, botId);

    await notifier.strategyDeactivated({
      id: botId.toString(),
      name: '<b>Evil</b>\r\nBcc: victim@example.com',
    });
    await send();

    const [mail] = mailer.sent;
    expect(mail?.subject).not.toMatch(/[\r\n]/);
    expect(mail?.html).not.toContain('<b>Evil');
    expect(mail?.html).not.toContain('<img');
    expect(mail?.html).toContain('&lt;b&gt;Evil&lt;/b&gt;');
    expect(mail?.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('does nothing when no one runs the strategy', async () => {
    const { error, notifier } = setup();

    await notifier.strategyDeactivated({ id: new Types.ObjectId().toString(), name: 'Strategy' });

    expect(await MailOutboxModel.countDocuments({})).toBe(0);
    expect(error).not.toHaveBeenCalled();
  });

  it('never rejects when the outbox cannot be written, and logs the kind of failure without any address', async () => {
    const { error, notifier } = setup();
    const botId = new Types.ObjectId();
    await connectUser((await createUser('alice@example.com'))._id, botId);
    vi.spyOn(MailOutboxModel, 'insertMany').mockRejectedValue(
      Object.assign(new Error('write refused for alice@example.com'), {
        name: 'MongoNetworkError',
      }),
    );

    await expect(
      notifier.strategyDeactivated({ id: botId.toString(), name: 'Strategy' }),
    ).resolves.toBeUndefined();

    expect(error).toHaveBeenCalled();
    expect(JSON.stringify(error.mock.calls)).toContain('MongoNetworkError');
    expect(JSON.stringify(error.mock.calls)).not.toContain('@example.com');
  });

  it('never rejects, even when the database lookup itself fails', async () => {
    const { error, notifier } = setup();

    await expect(
      notifier.strategyDeactivated({ id: 'not-an-object-id', name: 'Strategy' }),
    ).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledTimes(1);
  });
});

describe('strategyReactivated', () => {
  it('queues a mail only for the users whose bot the switch-off stopped, not for those who paused their own', async () => {
    const { mailer, notifier, send } = setup();
    const botId = new Types.ObjectId();
    const stopped = await createUser('stopped@example.com', 'Stopped');
    const ownPause = await createUser('own@example.com', 'Own');
    const running = await createUser('running@example.com', 'Running');
    await ConnectionModel.create({
      userId: stopped._id,
      botId,
      account: connectionAccountFixture(),
      status: 'paused',
      pauseReason: 'strategy_deactivated',
    });
    await connectUser(ownPause._id, botId, 'paused');
    await connectUser(running._id, botId, 'active');

    await notifier.strategyReactivated({ id: botId.toString(), name: 'BTC 1D · Strategy 1' });
    await send();

    expect(mailer.sent.map((mail) => mail.to)).toEqual(['stopped@example.com']);
  });

  it('says the strategy is back, that the bot stays off until they turn it on, and links to it', async () => {
    const { mailer, notifier, send } = setup();
    const botId = new Types.ObjectId();
    const user = await createUser('alice@example.com', 'Alice');
    await ConnectionModel.create({
      userId: user._id,
      botId,
      account: connectionAccountFixture(),
      status: 'paused',
      pauseReason: 'strategy_deactivated',
    });

    await notifier.strategyReactivated({ id: botId.toString(), name: 'BTC 1D · Strategy 1' });
    await send();

    const [mail] = mailer.sent;
    expect(mail?.subject).toBe('האסטרטגיה "BTC 1D · Strategy 1" חזרה לפעילות');
    expect(mail?.text).toContain('שלום Alice,');
    expect(mail?.text).toContain('נשאר כבוי');
    expect(mail?.text).toContain('עד שתפעיל אותו בעצמך');
    expect(mail?.text).toContain('הוא באחריותך');
    expect(mail?.text).toContain('http://localhost:5173/bots');
  });

  it('never rejects, and queues nothing, when no one was stopped', async () => {
    const { error, notifier } = setup();

    await expect(
      notifier.strategyReactivated({ id: new Types.ObjectId().toString(), name: 'Strategy' }),
    ).resolves.toBeUndefined();

    expect(await MailOutboxModel.countDocuments({})).toBe(0);
    expect(error).not.toHaveBeenCalled();
  });
});
