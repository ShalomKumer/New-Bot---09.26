import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { useMemoryMongo } from '../../test/helpers.js';
import { backfillMessageActivity } from './backfill-message-activity.js';
import { ContactMessageModel } from './contact-message.model.js';
import { ContactReplyModel } from './contact-reply.model.js';

useMemoryMongo();

const owner = new Types.ObjectId();
const operator = new Types.ObjectId();
const messageId = new Types.ObjectId();

describe('ContactReply', () => {
  it('names the operator of a support reply, and no one on a reply of the person', async () => {
    await expect(
      ContactReplyModel.create({ messageId, userId: owner, author: 'support', text: 'שלום' }),
    ).rejects.toThrow();
    await expect(
      ContactReplyModel.create({
        messageId,
        userId: owner,
        author: 'person',
        text: 'שלום',
        operatorId: operator,
      }),
    ).rejects.toThrow();

    await ContactReplyModel.create({ messageId, userId: owner, author: 'person', text: 'תודה' });
    await ContactReplyModel.create({
      messageId,
      userId: owner,
      author: 'support',
      text: 'בשמחה',
      operatorId: operator,
    });
    expect(await ContactReplyModel.countDocuments({ messageId })).toBe(2);
  });

  it('knows only the person and the support as writers', async () => {
    await expect(
      // The type forbids it; the database must too.
      ContactReplyModel.create({
        messageId,
        userId: owner,
        author: 'operator' as unknown as 'person',
        text: 'x',
      }),
    ).rejects.toThrow();
  });

  it('holds the longest text of a message and not one character more', async () => {
    await ContactReplyModel.create({
      messageId,
      userId: owner,
      author: 'person',
      text: 'א'.repeat(2000),
    });
    await expect(
      ContactReplyModel.create({
        messageId,
        userId: owner,
        author: 'person',
        text: 'א'.repeat(2001),
      }),
    ).rejects.toThrow();
  });

  it('is read through indexes that end in its id', async () => {
    const indexes = await ContactReplyModel.collection.indexes();
    for (const index of indexes.filter((each) => each.name !== '_id_')) {
      expect(Object.keys(index.key).at(-1), index.name).toBe('_id');
    }
  });
});

describe('backfillMessageActivity', () => {
  it('gives a message from before the conversation the time it was written, and touches no other', async () => {
    const written = new Date('2026-09-01T08:00:00.000Z');
    // Straight to the driver: a row as it was stored before `activityAt` existed.
    const { insertedId } = await ContactMessageModel.collection.insertOne({
      userId: owner,
      topic: 'bots',
      message: 'הודעה ישנה מלפני השיחה',
      state: 'open',
      createdAt: written,
      updatedAt: written,
    });
    const recent = await ContactMessageModel.create({
      userId: owner,
      topic: 'bots',
      message: 'הודעה חדשה עם שיחה',
      activityAt: new Date('2026-11-20T08:00:00.000Z'),
    });

    expect(await backfillMessageActivity()).toBe(1);

    const old = await ContactMessageModel.findById(insertedId).lean();
    expect(old?.activityAt?.toISOString()).toBe(written.toISOString());
    const untouched = await ContactMessageModel.findById(recent._id).lean();
    expect(untouched?.activityAt?.toISOString()).toBe('2026-11-20T08:00:00.000Z');
  });

  it('changes nothing the second time', async () => {
    await ContactMessageModel.collection.insertOne({
      email: 'visitor@example.com',
      topic: 'other',
      message: 'הודעה של מבקר מלפני השיחה',
      state: 'open',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    expect(await backfillMessageActivity()).toBe(1);
    expect(await backfillMessageActivity()).toBe(0);
  });
});
