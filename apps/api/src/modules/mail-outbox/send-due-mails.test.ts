import { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { israelTime } from '../../platform/mail/letter/israel-time.js';
import type { LetterMailer } from '../../platform/mail/letter/letter-mailer.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import {
  ConnectionModel,
  ContactMessageModel,
  OrderModel,
  UserModel,
} from '../../platform/db/models.js';
import {
  seedBot,
  seedStrategy,
  seedUser,
  orderContextFixture,
} from '../../test/engine-fixtures.js';
import { createEngineHarness, T0 } from '../../test/engine-scene.js';
import { useMemoryMongo } from '../../test/helpers.js';
import { drainOutbox } from '../../test/outbox.js';
import { enqueueMail } from './enqueue-mail.js';
import type { MailRequest } from './outbox-kinds.js';
import { MAIL_GIVE_UP_AFTER_MS, MAIL_LEASE_MS } from './outbox.constants.js';
import { MailOutboxModel } from './outbox.model.js';
import { sendDueMails } from './send-due-mails.js';

useMemoryMongo();

const { lines, logger, now, advance, reset } = createEngineHarness();
beforeEach(reset);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const WEB = 'https://site.example';

const queue = (request: MailRequest) => enqueueMail(request, { logger, now });

/** A strategy and a person, and the mail of "the strategy is back" for them, with the event at `T0`. */
const reactivation = async (userOverrides: Record<string, unknown> = {}) => {
  const strategy = await seedStrategy({ name: 'ETH שבועי' });
  const user = await seedUser({ displayName: 'דנה', ...userOverrides });
  const request: MailRequest = {
    kind: 'strategy_reactivated',
    userId: user._id,
    strategyId: strategy._id,
    strategyName: 'ETH שבועי',
    occurredAt: T0,
  };
  return { strategy, user, request };
};

/** One tick over a provider, at the harness's clock. */
const tick = (mailer: LetterMailer, extra: { limit?: number } = {}) =>
  sendDueMails({ mailer, logger, webAppUrl: WEB, now, ...extra });

const memoryLetters = () => {
  const memory = createMemoryMailer();
  const mailer: LetterMailer = {
    send: async (letter) => {
      await memory.send({ to: letter.to, subject: letter.subject, text: JSON.stringify(letter) });
    },
  };
  return { memory, mailer };
};

const row = async () => (await MailOutboxModel.findOne({}).lean())!;

describe('sendDueMails', () => {
  it('sends a mail that is due, to the address the account has, and marks the row sent', async () => {
    const memory = createMemoryMailer();
    const { user, request } = await reactivation();
    await queue(request);

    const result = await drainOutbox({ mailer: memory, now });

    expect(result).toMatchObject({ sent: 1, retried: 0, givenUp: 0, dropped: 0 });
    expect(memory.sent).toHaveLength(1);
    expect(memory.sent[0]?.to).toBe(user.email);
    expect(memory.sent[0]?.subject).toContain('ETH שבועי');
    expect(memory.sent[0]?.text).toContain('http://localhost:5173/bots');
    expect(await row()).toMatchObject({ status: 'sent', attempts: 1, doneAt: T0 });
    expect((await row()).leaseUntil).toBeUndefined();
  });

  it('sends nothing twice: a row that was sent is not taken again', async () => {
    const memory = createMemoryMailer();
    const { request } = await reactivation();
    await queue(request);

    await drainOutbox({ mailer: memory, now });
    await drainOutbox({ mailer: memory, now });

    expect(memory.sent).toHaveLength(1);
  });

  it('mails an address that was changed while the mail waited: the address is read when the mail is SENT', async () => {
    const memory = createMemoryMailer();
    const { user, request } = await reactivation();
    await queue(request);
    await UserModel.updateOne({ _id: user._id }, { email: 'new-address@example.test' });

    await drainOutbox({ mailer: memory, now });

    expect(memory.sent.map((mail) => mail.to)).toEqual(['new-address@example.test']);
  });

  describe('when the provider fails', () => {
    const failing: LetterMailer = {
      send: () => Promise.reject(new TypeError('550 rejected: owner@example.com')),
    };

    it('keeps the mail, counts the try, waits a minute, and records the NAME of the failure - never its text or the address', async () => {
      const { user, request } = await reactivation();
      await queue(request);

      const result = await tick(failing);

      expect(result).toMatchObject({ sent: 0, retried: 1 });
      expect(await row()).toMatchObject({
        status: 'queued',
        attempts: 1,
        lastError: 'TypeError',
        nextAttemptAt: new Date(T0.getTime() + MINUTE),
      });
      expect((await row()).leaseUntil).toBeUndefined();
      const logged = lines.join(' ');
      expect(logged).toContain('A mail could not be sent; it will be tried again');
      expect(logged).toContain('TypeError');
      expect(logged).not.toContain(user.email);
      // The provider's own words, never a bare number: every log line carries a clock in milliseconds and a process id, and a number can be in either.
      expect(logged).not.toContain('rejected');
      expect(logged).not.toContain('owner@example.com');
      expect(JSON.stringify(await row())).not.toContain('owner@example.com');
    });

    it('waits twice as long after each failed try, and does not try before the wait is over', async () => {
      const { request } = await reactivation();
      await queue(request);

      await tick(failing);
      expect((await tick(failing)).retried).toBe(0);
      advance(MINUTE);
      await tick(failing);
      expect(await row()).toMatchObject({
        attempts: 2,
        nextAttemptAt: new Date(T0.getTime() + MINUTE + 2 * MINUTE),
      });
    });

    it('sends the mail when the provider is back, and it still says when the EVENT happened - not when it went', async () => {
      const { memory, mailer } = memoryLetters();
      const { request } = await reactivation();
      await queue(request);
      await tick(failing);
      advance(3 * HOUR);

      await tick(mailer);

      expect(memory.sent).toHaveLength(1);
      const said = memory.sent[0]?.text ?? '';
      expect(said).toContain(JSON.stringify(T0).slice(1, -1));
      expect(said).not.toContain(JSON.stringify(now()).slice(1, -1));
      expect(await row()).toMatchObject({ status: 'sent', attempts: 2 });
    });

    it('a mail whose letter says "when" prints the event time in Israel time, whatever the hour it left', async () => {
      const memory = createMemoryMailer();
      const { request } = await reactivation();
      await queue(request);
      advance(3 * HOUR);

      await drainOutbox({ mailer: memory, now });

      expect(memory.sent[0]?.text).toContain(israelTime(T0));
      expect(memory.sent[0]?.text).not.toContain(israelTime(now()));
    });

    it('never goes on for ever: past 24 hours after the event the mail is given up, kept as a row with the name of the failure, and nothing is sent', async () => {
      const memory = createMemoryMailer();
      const { request } = await reactivation();
      await queue(request);
      advance(MAIL_GIVE_UP_AFTER_MS);

      const result = await drainOutbox({ mailer: memory, now });

      expect(result.givenUp).toBe(1);
      expect(memory.sent).toEqual([]);
      expect(await row()).toMatchObject({
        status: 'given_up',
        doneAt: now(),
        lastError: 'too_old',
      });
    });

    it('a try that fails just as the day runs out is given up with the failure, not set for another', async () => {
      const { request } = await reactivation();
      await queue(request);
      advance(MAIL_GIVE_UP_AFTER_MS - 1);
      const slow: LetterMailer = {
        send: () => {
          advance(2);
          return Promise.reject(new TypeError('timed out'));
        },
      };

      const result = await tick(slow);

      expect(result).toMatchObject({ retried: 0, givenUp: 1 });
      expect(await row()).toMatchObject({ status: 'given_up', lastError: 'TypeError' });
    });
  });

  it('one mail that fails does not hold back the next', async () => {
    const memory = createMemoryMailer();
    const a = await reactivation({ email: 'bad@example.test' });
    const b = await reactivation({ email: 'good@example.test' });
    await queue(a.request);
    await queue(b.request);
    const picky: LetterMailer = {
      send: async (letter) => {
        if (letter.to === 'bad@example.test') throw new TypeError('rejected');
        await memory.send({ to: letter.to, subject: letter.subject, text: '' });
      },
    };

    const result = await tick(picky);

    expect(result).toMatchObject({ sent: 1, retried: 1 });
    expect(memory.sent.map((mail) => mail.to)).toEqual(['good@example.test']);
  });

  it('takes at most the limit of one tick, and the rest wait for the next', async () => {
    for (let i = 0; i < 3; i += 1) await queue((await reactivation()).request);
    const { mailer, memory } = memoryLetters();

    expect((await tick(mailer, { limit: 2 })).sent).toBe(2);
    expect(memory.sent).toHaveLength(2);
    expect((await tick(mailer, { limit: 2 })).sent).toBe(1);
    expect(memory.sent).toHaveLength(3);
  });

  describe('a mail that has nobody to go to is deleted at once, not kept for a week', () => {
    it.each([
      ['suspended', { status: 'suspended' }],
      ['closing', { status: 'closing' }],
    ])('an account that is %s', async (_name, change) => {
      const memory = createMemoryMailer();
      const { user, request } = await reactivation();
      await queue(request);
      await UserModel.updateOne({ _id: user._id }, change);

      const result = await drainOutbox({ mailer: memory, now });

      expect(result).toMatchObject({ sent: 0, dropped: 1 });
      expect(memory.sent).toEqual([]);
      expect(await MailOutboxModel.countDocuments({})).toBe(0);
    });

    it('an account that is gone', async () => {
      const memory = createMemoryMailer();
      const { user, request } = await reactivation();
      await queue(request);
      await UserModel.deleteOne({ _id: user._id });

      await drainOutbox({ mailer: memory, now });

      expect(memory.sent).toEqual([]);
      expect(await MailOutboxModel.countDocuments({})).toBe(0);
    });

    it('a row that holds nothing the letter needs (the strategy name of a strategy mail)', async () => {
      const memory = createMemoryMailer();
      const { user } = await reactivation();
      await MailOutboxModel.create({
        kind: 'strategy_deactivated',
        userId: user._id,
        key: 'broken',
        subjectId: new Types.ObjectId(),
        occurredAt: T0,
        nextAttemptAt: T0,
      });

      await drainOutbox({ mailer: memory, now });

      expect(memory.sent).toEqual([]);
      expect(await MailOutboxModel.countDocuments({})).toBe(0);
    });
  });

  describe('a worker that stopped in the middle', () => {
    it('leaves its mail alone while the lease holds, and the next worker sends it when the lease has run out (at least once)', async () => {
      const { mailer, memory } = memoryLetters();
      const { request } = await reactivation();
      await queue(request);
      // The first worker took the mail, and died.
      await MailOutboxModel.updateOne(
        {},
        { leaseUntil: new Date(T0.getTime() + MAIL_LEASE_MS), attempts: 1 },
      );

      expect((await tick(mailer)).sent).toBe(0);
      advance(MAIL_LEASE_MS);
      expect((await tick(mailer)).sent).toBe(1);

      expect(memory.sent).toHaveLength(1);
      expect(await row()).toMatchObject({ status: 'sent', attempts: 2 });
    });

    it('a mail that left but could not be marked is not a failed send: it is logged, and it goes again after the lease', async () => {
      const { mailer, memory } = memoryLetters();
      const { request } = await reactivation();
      await queue(request);
      const update = vi.spyOn(MailOutboxModel, 'updateOne');
      update.mockRejectedValueOnce(Object.assign(new Error('lost'), { name: 'MongoNetworkError' }));

      const first = await tick(mailer);
      update.mockRestore();

      expect(first).toMatchObject({ sent: 1, retried: 0 });
      expect(lines.join(' ')).toContain('A mail was sent but its row could not be marked');
      advance(MAIL_LEASE_MS);
      await tick(mailer);
      expect(memory.sent).toHaveLength(2);
    });
  });
});

describe('the letter of each kind is built from what is true when it is sent', () => {
  const admin = (overrides: Record<string, unknown> = {}) =>
    seedUser({ role: 'admin', emailVerified: true, ...overrides });

  it('a refused alert goes to an active, verified admin only, and says the strategy and the reason', async () => {
    const memory = createMemoryMailer();
    const strategy = await seedStrategy({ name: 'ETH שבועי' });
    const good = await admin();
    const unverified = await admin({ emailVerified: false });
    const demoted = await seedUser({ role: 'user', emailVerified: true });
    for (const person of [good, unverified, demoted]) {
      await queue({
        kind: 'alert_refused',
        userId: person._id,
        strategyId: strategy._id,
        strategyName: 'ETH שבועי',
        reason: 'wrong_secret',
        occurredAt: T0,
      });
    }

    const result = await drainOutbox({ mailer: memory, now });

    expect(result).toMatchObject({ sent: 1, dropped: 2 });
    expect(memory.sent.map((mail) => mail.to)).toEqual([good.email]);
    expect(memory.sent[0]?.subject).toContain('ETH שבועי');
  });

  it('a refused alert with a reason nobody is mailed about is dropped', async () => {
    const memory = createMemoryMailer();
    const strategy = await seedStrategy();
    const good = await admin();
    await MailOutboxModel.create({
      kind: 'alert_refused',
      userId: good._id,
      key: 'k',
      subjectId: strategy._id,
      strategyName: 'x',
      reason: 'unknown_strategy',
      occurredAt: T0,
      nextAttemptAt: T0,
    });

    await drainOutbox({ mailer: memory, now });

    expect(memory.sent).toEqual([]);
    expect(await MailOutboxModel.countDocuments({})).toBe(0);
  });

  describe('something waits in the inbox', () => {
    const VISITOR_TEXT = 'אני לא מצליח להיכנס, הסיסמה שלי היא hunter2';
    const VISITOR_ADDRESS = 'stranger@example.test';

    const waiting = (overrides: Record<string, unknown> = {}) =>
      ContactMessageModel.create({
        email: VISITOR_ADDRESS,
        topic: 'account',
        message: VISITOR_TEXT,
        ...overrides,
      });

    const ask = (userId: Types.ObjectId) =>
      queue({ kind: 'contact_waiting', userId, occurredAt: T0 });

    it('goes to an active, verified admin only, with the link to the inbox and nothing a person wrote', async () => {
      const memory = createMemoryMailer();
      await waiting();
      const good = await admin();
      const unverified = await admin({ emailVerified: false });
      const demoted = await seedUser({ role: 'user', emailVerified: true });
      const suspended = await admin({ status: 'suspended' });
      for (const person of [good, unverified, demoted, suspended]) await ask(person._id);

      const result = await drainOutbox({ mailer: memory, now });

      expect(result).toMatchObject({ sent: 1, dropped: 3 });
      expect(memory.sent.map((mail) => mail.to)).toEqual([good.email]);
      const mail = memory.sent[0]!;
      expect(mail.subject).toBe('פנייה חדשה מחכה לתשובה');
      expect(mail.text).toContain('http://localhost:5173/admin/messages');
      const everything = `${mail.subject}\n${mail.text}\n${mail.html ?? ''}`;
      expect(everything).not.toContain(VISITOR_TEXT);
      expect(everything).not.toContain('hunter2');
      expect(everything).not.toContain(VISITOR_ADDRESS);
    });

    it('is dropped when nothing waits any more: the inbox is empty, the message handled, or the support has the last word', async () => {
      const memory = createMemoryMailer();
      const boss = await admin();

      await ask(boss._id);
      expect(await drainOutbox({ mailer: memory, now })).toMatchObject({ sent: 0, dropped: 1 });

      const answered = await waiting({ lastReplyBy: 'support' });
      await waiting({ state: 'handled' });
      advance(HOUR);
      await queue({
        kind: 'contact_waiting',
        userId: boss._id,
        occurredAt: new Date(T0.getTime() + HOUR),
      });
      expect(await drainOutbox({ mailer: memory, now })).toMatchObject({ sent: 0, dropped: 1 });
      expect(memory.sent).toEqual([]);

      // The person answers the support: the message waits again, and the next mail goes.
      await ContactMessageModel.updateOne({ _id: answered._id }, { lastReplyBy: 'person' });
      await queue({
        kind: 'contact_waiting',
        userId: boss._id,
        occurredAt: new Date(T0.getTime() + 2 * HOUR),
      });
      expect(await drainOutbox({ mailer: memory, now })).toMatchObject({ sent: 1, dropped: 0 });
    });

    it('says when the message was written, not when the mail left', async () => {
      const memory = createMemoryMailer();
      await waiting();
      const boss = await admin();
      await ask(boss._id);
      advance(10 * MINUTE);

      await drainOutbox({ mailer: memory, now });

      expect(memory.sent[0]?.text).toContain(israelTime(T0));
    });
  });

  describe('a bot that was stopped for its key', () => {
    const queued = async () => {
      const strategy = await seedStrategy({ name: 'ETH שבועי' });
      const user = await seedUser({ displayName: 'דנה' });
      const bot = await seedBot({
        userId: user._id,
        strategyId: strategy._id,
        account: { label: 'משני 7' },
      });
      await queue({
        kind: 'key_rejected',
        userId: user._id,
        connectionId: bot._id,
        occurredAt: T0,
      });
      return { strategy, user, bot };
    };

    it('names the strategy and the sub-account as they are NOW (the label is the owner’s, read at the send) and says when the bot was stopped', async () => {
      const memory = createMemoryMailer();
      const { bot, user } = await queued();
      await ConnectionModel.updateOne({ _id: bot._id }, { 'account.label': 'שם חדש' });
      advance(2 * HOUR);

      await drainOutbox({ mailer: memory, now });

      expect(memory.sent).toHaveLength(1);
      expect(memory.sent[0]?.to).toBe(user.email);
      expect(memory.sent[0]?.text).toContain('שם חדש');
      expect(memory.sent[0]?.text).toContain(israelTime(T0));
    });

    it('is dropped when the bot is gone, when the strategy is gone, or when the bot is not that person’s', async () => {
      const memory = createMemoryMailer();
      const gone = await queued();
      await ConnectionModel.deleteOne({ _id: gone.bot._id });
      const orphan = await queued();
      await orphan.strategy.deleteOne();
      const stranger = await queued();
      await MailOutboxModel.updateOne(
        { subjectId: stranger.bot._id },
        { userId: new Types.ObjectId() },
      );

      const result = await drainOutbox({ mailer: memory, now });

      expect(result.sent).toBe(0);
      expect(memory.sent).toEqual([]);
    });
  });

  describe('an order', () => {
    const anOrder = async (overrides: Record<string, unknown> = {}) => {
      const strategy = await seedStrategy({ name: 'ETH שבועי' });
      const user = await seedUser({ displayName: 'דנה' });
      const bot = await seedBot({ userId: user._id, strategyId: strategy._id });
      const order = await OrderModel.create({
        ...orderContextFixture({ strategyId: strategy._id, accountLabel: 'משני 7' }),
        signalId: new Types.ObjectId(),
        connectionId: bot._id,
        userId: user._id,
        exchange: 'binance',
        symbol: 'BTCUSDT',
        side: 'buy',
        clientOrderId: `o-${new Types.ObjectId().toString().slice(-12)}`,
        status: 'held',
        ...overrides,
      });
      return { strategy, user, bot, order };
    };

    it('that waits for its owner: says the strategy, the pair, the reason, and links to the bot’s own page', async () => {
      const memory = createMemoryMailer();
      const { order, user, bot } = await anOrder();
      await queue({
        kind: 'order_held',
        userId: user._id,
        orderId: order._id,
        reason: 'exchange_failures',
        occurredAt: T0,
      });

      await drainOutbox({ mailer: memory, now });

      expect(memory.sent).toHaveLength(1);
      const mail = memory.sent[0]!;
      expect(mail.to).toBe(user.email);
      expect(mail.subject).toContain('ETH שבועי');
      expect(mail.text).toContain('BTCUSDT');
      expect(mail.text).toContain('משני 7');
      expect(mail.text).toContain('הבורסה לא ענתה');
      expect(mail.text).toContain(`/bots/${bot._id.toString()}`);
    });

    it('that waits because the exchange refused the key: says the bot stopped and what must be done before it can be sent', async () => {
      const memory = createMemoryMailer();
      const { order, user, bot } = await anOrder({ heldReason: 'key_rejected' });
      await queue({
        kind: 'order_held',
        userId: user._id,
        orderId: order._id,
        reason: 'key_rejected',
        occurredAt: T0,
      });

      await drainOutbox({ mailer: memory, now });

      expect(memory.sent).toHaveLength(1);
      const mail = memory.sent[0]!;
      expect(mail.text).toContain('הבורסה דחתה את המפתח של הבוט, ולכן הבוט נעצר');
      expect(mail.text).toContain('להחליף את המפתח ולהפעיל את הבוט מחדש');
      expect(mail.text).toContain(`/bots/${bot._id.toString()}`);
    });

    it('whose buy failed for lack of dollars: says that nothing was bought and that the bot goes on', async () => {
      const memory = createMemoryMailer();
      const { order, user } = await anOrder({
        status: 'failed',
        failureKind: 'insufficient_balance',
      });
      await queue({
        kind: 'buy_failed_no_funds',
        userId: user._id,
        orderId: order._id,
        occurredAt: T0,
      });

      await drainOutbox({ mailer: memory, now });

      expect(memory.sent).toHaveLength(1);
      expect(memory.sent[0]?.subject).toContain('לא בוצעה');
      expect(memory.sent[0]?.text).toContain('לא נקנה דבר');
    });

    it('that ended unconfirmed: says that nobody knows whether it was done, why, and that it is not sent again', async () => {
      const memory = createMemoryMailer();
      const { order, user, bot } = await anOrder({
        status: 'unconfirmed',
        error: 'possible_trade',
      });
      await queue({
        kind: 'order_unconfirmed',
        userId: user._id,
        orderId: order._id,
        reason: 'possible_trade',
        occurredAt: T0,
      });

      await drainOutbox({ mailer: memory, now });

      expect(memory.sent).toHaveLength(1);
      const mail = memory.sent[0]!;
      expect(mail.to).toBe(user.email);
      expect(mail.subject).toContain('ETH שבועי');
      expect(mail.subject).toContain('אולי בוצעה');
      expect(mail.text).toContain('BTCUSDT');
      expect(mail.text).toContain('משני 7');
      expect(mail.text).toContain('יש עסקה מאותו סוג');
      expect(mail.text).toContain('היא לא תישלח שוב');
      expect(mail.text).toContain(`/bots/${bot._id.toString()}`);
    });

    it('that ended unconfirmed is dropped when the order is not unconfirmed, is gone, or is not that person’s', async () => {
      const memory = createMemoryMailer();
      const other = await anOrder({ status: 'filled' });
      const mine = await anOrder({ status: 'unconfirmed' });
      const theirs = await anOrder({ status: 'unconfirmed' });
      await queue({
        kind: 'order_unconfirmed',
        userId: other.user._id,
        orderId: other.order._id,
        reason: 'possible_trade',
        occurredAt: T0,
      });
      await queue({
        kind: 'order_unconfirmed',
        userId: mine.user._id,
        orderId: theirs.order._id,
        reason: 'possible_trade',
        occurredAt: T0,
      });
      await queue({
        kind: 'order_unconfirmed',
        userId: mine.user._id,
        orderId: new Types.ObjectId(),
        reason: 'could_not_ask',
        occurredAt: T0,
      });

      const result = await drainOutbox({ mailer: memory, now });

      expect(result).toMatchObject({ sent: 0, dropped: 3 });
      expect(memory.sent).toEqual([]);
    });

    it('that ended unconfirmed with a reason the letter does not know is dropped, not sent with words that were never approved', async () => {
      const memory = createMemoryMailer();
      const { order, user } = await anOrder({ status: 'unconfirmed' });
      await queue({
        kind: 'order_unconfirmed',
        userId: user._id,
        orderId: order._id,
        reason: 'possible_trade',
        occurredAt: T0,
      });
      await MailOutboxModel.updateOne({ subjectId: order._id }, { reason: 'something_else' });

      const result = await drainOutbox({ mailer: memory, now });

      expect(result).toMatchObject({ sent: 0, dropped: 1 });
    });

    it('that waits for its owner is dropped once the order no longer waits: renewed, closed by a newer alert, or sent', async () => {
      const memory = createMemoryMailer();
      for (const status of ['pending', 'skipped', 'filled'] as const) {
        const { order, user } = await anOrder({ status });
        await queue({
          kind: 'order_held',
          userId: user._id,
          orderId: order._id,
          reason: 'too_old',
          occurredAt: T0,
        });
      }

      const result = await drainOutbox({ mailer: memory, now });

      expect(result).toMatchObject({ sent: 0, dropped: 3 });
      expect(memory.sent).toEqual([]);
    });

    it('is dropped when the order is gone, or is not that person’s', async () => {
      const memory = createMemoryMailer();
      const mine = await anOrder();
      const theirs = await anOrder();
      await queue({
        kind: 'order_held',
        userId: mine.user._id,
        orderId: theirs.order._id,
        reason: 'too_old',
        occurredAt: T0,
      });
      await queue({
        kind: 'buy_failed_no_funds',
        userId: mine.user._id,
        orderId: new Types.ObjectId(),
        occurredAt: T0,
      });

      const result = await drainOutbox({ mailer: memory, now });

      expect(result).toMatchObject({ sent: 0, dropped: 2 });
    });
  });
});
