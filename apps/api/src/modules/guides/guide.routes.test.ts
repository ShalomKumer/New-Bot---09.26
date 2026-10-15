import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { GUIDE_IMAGE_MAX_BYTES, type GuideStep } from '@app/shared';
import { createApp } from '../../app.js';
import {
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  useMemoryMongo,
  ACCEPTED_LEGAL,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { UserModel } from '../users/user.model.js';
import { GuideModel } from './guide.model.js';
import { GuideImageModel } from './guide-image.model.js';

useMemoryMongo();

const env = createTestEnv();
const app = createApp({ env, logger: createTestLogger(env), isDatabaseConnected: () => true });

const PASSWORD = 'correct horse battery staple';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);

const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const registerUser = async (email: string, role?: 'admin', twoFactor = true) => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName: 'Shalom', legal: ACCEPTED_LEGAL });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne(
    { _id: userId },
    { $set: { emailVerified: true, ...(role !== undefined ? { role } : {}) } },
  );
  // Admin routes want two-factor on (`requireRole`): the account is left the way the product leaves it.
  if (role === 'admin' && twoFactor) await enableTwoFactorFor(userId, env);
  return { cookie: cookieHeader(res), userId };
};

const registerAdmin = (email = 'admin@example.com') => registerUser(email, 'admin');
/** An admin who has not turned two-factor on: the role alone, what a stolen password gets. */
const registerAdminWithoutTwoFactor = (email = 'weak-admin@example.com') =>
  registerUser(email, 'admin', false);

const step = (overrides: Partial<GuideStep> = {}): GuideStep => ({
  id: 's1',
  title: 'פתיחת תת-חשבון',
  blocks: [{ id: 'b1', type: 'paragraph', text: 'נכנסים להגדרות.' }],
  ...overrides,
});

const save = (cookie: string, body: unknown, exchange = 'binance') =>
  request(app)
    .put(`/api/admin/guides/${exchange}`)
    .set('Cookie', cookie)
    .send(body as object);

const upload = (cookie: string, data: Buffer, type = 'image/png', exchange = 'binance') =>
  request(app)
    .post(`/api/admin/guides/${exchange}/images`)
    .set('Cookie', cookie)
    .set('Content-Type', type)
    .send(data);

const read = (cookie: string, exchange = 'binance') =>
  request(app).get(`/api/guides/${exchange}`).set('Cookie', cookie);

describe('GET /api/guides/:exchange', () => {
  it('requires a signed-in user', async () => {
    expect((await request(app).get('/api/guides/binance')).status).toBe(401);
  });

  it('refuses a signed-in user whose email is not verified', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: 'unverified@example.com',
      password: PASSWORD,
      displayName: 'Shalom',
      legal: ACCEPTED_LEGAL,
    });
    const blocked = await read(cookieHeader(res));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('answers an exchange nobody has written a guide for with an empty one at version 0', async () => {
    const { cookie } = await registerUser('user@example.com');
    const res = await read(cookie);
    expect(res.status).toBe(200);
    expect(res.body.guide).toEqual({ exchange: 'binance', steps: [], version: 0, updatedAt: null });
  });

  it('shows a regular user the guide an admin saved', async () => {
    const admin = await registerAdmin();
    const user = await registerUser('user@example.com');
    await save(admin.cookie, { expectedVersion: 0, steps: [step()] });

    const res = await read(user.cookie);

    expect(res.status).toBe(200);
    expect(res.body.guide).toMatchObject({ exchange: 'binance', version: 1, steps: [step()] });
    expect(typeof res.body.guide.updatedAt).toBe('string');
  });

  it('serves the guide of an exchange that is modelled but not yet connectable', async () => {
    const admin = await registerAdmin();
    await save(admin.cookie, { expectedVersion: 0, steps: [step()] }, 'bybit');
    expect((await read(admin.cookie, 'bybit')).body.guide.steps).toHaveLength(1);
  });

  it.each(['kraken', 'BINANCE', 'binance%20', '..'])('404s for %s', async (exchange) => {
    const { cookie } = await registerUser('user@example.com');
    expect((await read(cookie, exchange)).status).toBe(404);
  });

  it("keeps each exchange's guide separate", async () => {
    const admin = await registerAdmin();
    await save(admin.cookie, { expectedVersion: 0, steps: [step({ title: 'בינאנס' })] });
    expect((await read(admin.cookie, 'bybit')).body.guide.steps).toEqual([]);
  });
});

describe('PUT /api/admin/guides/:exchange', () => {
  it('requires a signed-in user', async () => {
    const res = await request(app)
      .put('/api/admin/guides/binance')
      .send({ expectedVersion: 0, steps: [] });
    expect(res.status).toBe(401);
  });

  it('refuses a regular user, and stores nothing', async () => {
    const { cookie } = await registerUser('user@example.com');
    const res = await save(cookie, { expectedVersion: 0, steps: [step()] });
    expect(res.status).toBe(403);
    expect(await GuideModel.countDocuments()).toBe(0);
  });

  it('saves the first version, and the audit log names the admin and the exchange', async () => {
    const admin = await registerAdmin();
    const res = await save(admin.cookie, { expectedVersion: 0, steps: [step()] });

    expect(res.status).toBe(200);
    expect(res.body.guide).toMatchObject({ exchange: 'binance', version: 1, steps: [step()] });

    const entry = await auditEntry('guide.saved', admin.userId);
    expect(String(entry.actorUserId)).toBe(admin.userId);
    expect(entry.targetId).toBe('binance');
    expect(entry.metadata).toMatchObject({ version: 1, steps: 1, images: 0 });
  });

  it('saves the next version, and accepts an empty guide', async () => {
    const admin = await registerAdmin();
    await save(admin.cookie, { expectedVersion: 0, steps: [step()] });

    const res = await save(admin.cookie, { expectedVersion: 1, steps: [] });

    expect(res.status).toBe(200);
    expect(res.body.guide).toMatchObject({ version: 2, steps: [] });
  });

  it('refuses a save based on an old version, and keeps what is stored', async () => {
    const admin = await registerAdmin();
    await save(admin.cookie, { expectedVersion: 0, steps: [step({ title: 'ראשון' })] });
    await save(admin.cookie, { expectedVersion: 1, steps: [step({ title: 'שני' })] });

    const stale = await save(admin.cookie, { expectedVersion: 1, steps: [step({ title: 'ישן' })] });

    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('GUIDE_VERSION_CONFLICT');
    expect((await read(admin.cookie)).body.guide).toMatchObject({ version: 2 });
    expect((await read(admin.cookie)).body.guide.steps[0].title).toBe('שני');
  });

  it('refuses "first save" when a guide already exists, and a later version when none does', async () => {
    const admin = await registerAdmin();
    expect((await save(admin.cookie, { expectedVersion: 3, steps: [] })).status).toBe(409);

    await save(admin.cookie, { expectedVersion: 0, steps: [step()] });
    expect((await save(admin.cookie, { expectedVersion: 0, steps: [] })).status).toBe(409);
    expect(await GuideModel.countDocuments()).toBe(1);
  });

  it('lets exactly one of two simultaneous first saves win', async () => {
    const admin = await registerAdmin();
    const other = await registerAdmin('admin2@example.com');

    const [a, b] = await Promise.all([
      save(admin.cookie, { expectedVersion: 0, steps: [step({ title: 'א' })] }),
      save(other.cookie, { expectedVersion: 0, steps: [step({ title: 'ב' })] }),
    ]);

    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await GuideModel.countDocuments()).toBe(1);
  });

  it('lets exactly one of two simultaneous edits of the same version win', async () => {
    const admin = await registerAdmin();
    const other = await registerAdmin('admin2@example.com');
    await save(admin.cookie, { expectedVersion: 0, steps: [step()] });

    const [a, b] = await Promise.all([
      save(admin.cookie, { expectedVersion: 1, steps: [step({ title: 'א' })] }),
      save(other.cookie, { expectedVersion: 1, steps: [step({ title: 'ב' })] }),
    ]);

    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect((await GuideModel.findOne())?.version).toBe(2);
  });

  it.each([
    ['a missing version', { steps: [] }],
    ['a negative version', { expectedVersion: -1, steps: [] }],
    ['a field it does not know', { expectedVersion: 0, steps: [], exchange: 'bybit' }],
    ['a step with no title', { expectedVersion: 0, steps: [step({ title: ' ' })] }],
    [
      'an HTML block',
      {
        expectedVersion: 0,
        steps: [{ ...step(), blocks: [{ id: 'b1', type: 'html', text: '<b>x</b>' }] }],
      },
    ],
    [
      'an image that is a URL',
      {
        expectedVersion: 0,
        steps: [
          {
            ...step(),
            blocks: [{ id: 'b1', type: 'image', imageId: 'https://evil.example/x.png', alt: 'x' }],
          },
        ],
      },
    ],
    ['duplicate ids', { expectedVersion: 0, steps: [step(), step()] }],
    [
      '31 steps',
      {
        expectedVersion: 0,
        steps: Array.from({ length: 31 }, (_, i) => step({ id: `s${i}`, blocks: [] })),
      },
    ],
  ])('refuses %s', async (_label, body) => {
    const admin = await registerAdmin();
    const res = await save(admin.cookie, body);
    expect(res.status).toBe(400);
    expect(await GuideModel.countDocuments()).toBe(0);
  });

  it('refuses a body that is not JSON', async () => {
    const admin = await registerAdmin();
    const res = await request(app)
      .put('/api/admin/guides/binance')
      .set('Cookie', admin.cookie)
      .set('Content-Type', 'text/plain')
      .send('{"expectedVersion":0,"steps":[]}');
    expect(res.status).toBe(415);
  });

  it('404s for an exchange that does not exist', async () => {
    const admin = await registerAdmin();
    expect((await save(admin.cookie, { expectedVersion: 0, steps: [] }, 'kraken')).status).toBe(
      404,
    );
  });

  it('stores text exactly as written - markup is data, never interpreted', async () => {
    const admin = await registerAdmin();
    const text = '<img src=x onerror=alert(1)> **bold** [a](javascript:alert(1))';
    await save(admin.cookie, {
      expectedVersion: 0,
      steps: [step({ blocks: [{ id: 'b1', type: 'paragraph', text }] })],
    });

    const res = await read(admin.cookie);
    expect(res.body.guide.steps[0].blocks[0].text).toBe(text);
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });

  describe('images', () => {
    const withImage = (imageId: string): { expectedVersion: number; steps: GuideStep[] } => ({
      expectedVersion: 0,
      steps: [step({ blocks: [{ id: 'b1', type: 'image', imageId, alt: 'מסך ההגדרות' }] })],
    });

    it('accepts a reference to an image uploaded for this exchange', async () => {
      const admin = await registerAdmin();
      const { body } = await upload(admin.cookie, PNG);

      const res = await save(admin.cookie, withImage(body.image.id as string));

      expect(res.status).toBe(200);
      expect(res.body.guide.steps[0].blocks[0]).toMatchObject({ imageId: body.image.id });
    });

    it('refuses a reference to an image that does not exist', async () => {
      const admin = await registerAdmin();
      const res = await save(admin.cookie, withImage('a'.repeat(24)));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('GUIDE_IMAGE_UNKNOWN');
    });

    it('refuses an image uploaded for another exchange', async () => {
      const admin = await registerAdmin();
      const { body } = await upload(admin.cookie, PNG, 'image/png', 'bybit');
      const res = await save(admin.cookie, withImage(body.image.id as string));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('GUIDE_IMAGE_UNKNOWN');
    });

    it('deletes an image the new version no longer uses, and keeps the one it still uses', async () => {
      const admin = await registerAdmin();
      const kept = (await upload(admin.cookie, PNG)).body.image.id as string;
      const removed = (await upload(admin.cookie, JPEG, 'image/jpeg')).body.image.id as string;
      await save(admin.cookie, {
        expectedVersion: 0,
        steps: [
          step({
            blocks: [
              { id: 'b1', type: 'image', imageId: kept, alt: 'א' },
              { id: 'b2', type: 'image', imageId: removed, alt: 'ב' },
            ],
          }),
        ],
      });

      await save(admin.cookie, {
        expectedVersion: 1,
        steps: [step({ blocks: [{ id: 'b1', type: 'image', imageId: kept, alt: 'א' }] })],
      });

      expect(await GuideImageModel.findById(kept)).not.toBeNull();
      expect(await GuideImageModel.findById(removed)).toBeNull();
    });

    it('sweeps an upload that was never saved once it is old, but not a fresh one', async () => {
      const admin = await registerAdmin();
      const fresh = (await upload(admin.cookie, PNG)).body.image.id as string;
      const stale = (await upload(admin.cookie, PNG)).body.image.id as string;
      await ageImage(
        { _id: stale },
        { $set: { createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000) } },
      );

      await save(admin.cookie, { expectedVersion: 0, steps: [step()] });

      expect(await GuideImageModel.findById(fresh)).not.toBeNull();
      expect(await GuideImageModel.findById(stale)).toBeNull();
    });

    it("never sweeps another exchange's images", async () => {
      const admin = await registerAdmin();
      const other = (await upload(admin.cookie, PNG, 'image/png', 'bybit')).body.image.id as string;
      await ageImage(
        { _id: other },
        { $set: { createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000) } },
      );

      await save(admin.cookie, { expectedVersion: 0, steps: [step()] });

      expect(await GuideImageModel.findById(other)).not.toBeNull();
    });

    it('still saves when cleaning up old images fails', async () => {
      const admin = await registerAdmin();
      const id = (await upload(admin.cookie, PNG)).body.image.id as string;
      await save(admin.cookie, withImage(id));
      vi.spyOn(GuideImageModel, 'deleteMany').mockRejectedValueOnce(new Error('db hiccup'));

      const res = await save(admin.cookie, { expectedVersion: 1, steps: [step()] });

      expect(res.status).toBe(200);
      expect(res.body.guide.version).toBe(2);
      vi.restoreAllMocks();
    });

    it('does not sweep anything when the save is refused', async () => {
      const admin = await registerAdmin();
      const id = (await upload(admin.cookie, PNG)).body.image.id as string;
      await save(admin.cookie, withImage(id));

      await save(admin.cookie, { expectedVersion: 0, steps: [] }); // stale: refused

      expect(await GuideImageModel.findById(id)).not.toBeNull();
    });
  });
});

describe('a stored guide that no longer matches the schema', () => {
  it('reads as empty, keeps its version, and an admin can overwrite it', async () => {
    const admin = await registerAdmin();
    const user = await registerUser('user@example.com');
    await GuideModel.collection.insertOne({
      exchange: 'binance',
      steps: [{ wrong: 'shape' }],
      version: 3,
      updatedBy: new Types.ObjectId(admin.userId),
    });

    const read = await request(app).get('/api/guides/binance').set('Cookie', user.cookie);
    expect(read.status).toBe(200);
    expect(read.body.guide).toMatchObject({ steps: [], version: 3 });

    const fixed = await save(admin.cookie, { expectedVersion: 3, steps: [step()] });
    expect(fixed.status).toBe(200);
    expect(fixed.body.guide).toMatchObject({ version: 4, steps: [step()] });
  });
});

describe('POST /api/admin/guides/:exchange/images', () => {
  it('requires a signed-in user', async () => {
    const res = await request(app)
      .post('/api/admin/guides/binance/images')
      .set('Content-Type', 'image/png')
      .send(PNG);
    expect(res.status).toBe(401);
  });

  it('refuses a regular user, and stores nothing', async () => {
    const { cookie } = await registerUser('user@example.com');
    const res = await upload(cookie, PNG);
    expect(res.status).toBe(403);
    expect(await GuideImageModel.countDocuments()).toBe(0);
  });

  it('stores a PNG and answers with its id, type and size - never the bytes', async () => {
    const admin = await registerAdmin();
    const res = await upload(admin.cookie, PNG);

    expect(res.status).toBe(201);
    expect(res.body.image).toEqual({
      id: expect.stringMatching(/^[a-f0-9]{24}$/),
      contentType: 'image/png',
      size: PNG.length,
    });
    const stored = await GuideImageModel.findById(res.body.image.id);
    expect(stored?.exchange).toBe('binance');
    expect(String(stored?.createdBy)).toBe(admin.userId);
    expect(Buffer.from(stored!.data).equals(PNG)).toBe(true);

    const entry = await auditEntry('guide.image_uploaded', admin.userId);
    expect(entry.metadata).toMatchObject({ contentType: 'image/png', size: PNG.length });
  });

  it('goes by what the bytes are, not what the upload claims', async () => {
    const admin = await registerAdmin();
    const res = await upload(admin.cookie, JPEG, 'image/png');
    expect(res.status).toBe(201);
    expect(res.body.image.contentType).toBe('image/jpeg');
  });

  it.each([
    ['text labelled as a PNG', Buffer.from('not an image'), 'image/png'],
    ['HTML labelled as a PNG', Buffer.from('<script>alert(1)</script>'), 'image/png'],
    [
      'an SVG labelled as a PNG',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      'image/png',
    ],
    ['a GIF labelled as a JPEG', Buffer.from('GIF89a\x01\x00'), 'image/jpeg'],
  ])('refuses %s', async (_label, data, type) => {
    const admin = await registerAdmin();
    const res = await upload(admin.cookie, data, type);
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_IMAGE_TYPE');
    expect(await GuideImageModel.countDocuments()).toBe(0);
  });

  it.each(['image/svg+xml', 'image/gif', 'text/html', 'application/octet-stream'])(
    'refuses a body declared as %s',
    async (type) => {
      const admin = await registerAdmin();
      const res = await upload(admin.cookie, PNG, type);
      expect(res.status).toBe(415);
      expect(await GuideImageModel.countDocuments()).toBe(0);
    },
  );

  it('refuses a JSON body and an empty one', async () => {
    const admin = await registerAdmin();
    const json = await request(app)
      .post('/api/admin/guides/binance/images')
      .set('Cookie', admin.cookie)
      .send({ hello: 'world' });
    expect(json.status).toBe(415);

    const empty = await upload(admin.cookie, Buffer.alloc(0));
    expect(empty.status).toBe(415);
  });

  it('accepts an image of exactly the maximum size and refuses one byte more', async () => {
    const admin = await registerAdmin();
    const padded = (size: number) => Buffer.concat([PNG, Buffer.alloc(size - PNG.length)]);

    expect((await upload(admin.cookie, padded(GUIDE_IMAGE_MAX_BYTES))).status).toBe(201);

    const tooBig = await upload(admin.cookie, padded(GUIDE_IMAGE_MAX_BYTES + 1));
    expect(tooBig.status).toBe(413);
    expect(await GuideImageModel.countDocuments()).toBe(1);
  });

  it('404s for an exchange that does not exist', async () => {
    const admin = await registerAdmin();
    expect((await upload(admin.cookie, PNG, 'image/png', 'kraken')).status).toBe(404);
  });
});

describe('GET /api/guide-images/:id', () => {
  const uploadAs = async (cookie: string, data = PNG, type = 'image/png') =>
    (await upload(cookie, data, type)).body.image.id as string;

  /** Saves a guide that shows the image, which is what makes it visible to everyone signed in. */
  const publish = (cookie: string, imageId: string) =>
    save(cookie, {
      expectedVersion: 0,
      steps: [step({ blocks: [{ id: 'b1', type: 'image', imageId, alt: 'מסך ההגדרות' }] })],
    });

  it('requires a signed-in user', async () => {
    const admin = await registerAdmin();
    const id = await uploadAs(admin.cookie);
    expect((await request(app).get(`/api/guide-images/${id}`)).status).toBe(401);
  });

  it('serves the exact bytes with their type to a regular user, privately cacheable and unsniffable', async () => {
    const admin = await registerAdmin();
    const user = await registerUser('user@example.com');
    const id = await uploadAs(admin.cookie);
    await publish(admin.cookie, id);

    const res = await request(app)
      .get(`/api/guide-images/${id}`)
      .set('Cookie', user.cookie)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect((res.body as Buffer).equals(PNG)).toBe(true);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toContain('private');
    expect(res.headers['cache-control']).not.toContain('public');
    // Short, so a screenshot an admin removes stops being served from browser caches soon.
    expect(res.headers['cache-control']).not.toContain('immutable');
    expect(res.headers['cache-control']).toContain('max-age=300');
  });

  it('keeps nothing of a screenshot in an admin’s browser cache: a draft must not outlive their sign-out', async () => {
    const admin = await registerAdmin();
    const id = await uploadAs(admin.cookie);

    const draft = await request(app).get(`/api/guide-images/${id}`).set('Cookie', admin.cookie);

    expect(draft.status).toBe(200);
    expect(draft.headers['cache-control']).toBe('no-store');
  });

  it('keeps an unpublished screenshot from an admin without two-factor too, and gives it back with it', async () => {
    const admin = await registerAdmin();
    const id = await uploadAs(admin.cookie);
    expect(
      (await request(app).get(`/api/guide-images/${id}`).set('Cookie', admin.cookie)).status,
    ).toBe(200);

    // The same session, the same account: only the flag changes.
    await UserModel.updateOne({ _id: admin.userId }, { $set: { twoFactorEnabled: false } });
    expect(
      (await request(app).get(`/api/guide-images/${id}`).set('Cookie', admin.cookie)).status,
    ).toBe(404);

    await UserModel.updateOne({ _id: admin.userId }, { $set: { twoFactorEnabled: true } });
    expect(
      (await request(app).get(`/api/guide-images/${id}`).set('Cookie', admin.cookie)).status,
    ).toBe(200);
  });

  it('keeps an uploaded screenshot from everyone but admins until a saved guide shows it', async () => {
    const admin = await registerAdmin();
    const user = await registerUser('user@example.com');
    const id = await uploadAs(admin.cookie);

    // The admin can preview their own draft...
    expect(
      (await request(app).get(`/api/guide-images/${id}`).set('Cookie', admin.cookie)).status,
    ).toBe(200);
    // ...nobody else can, even knowing the id.
    const hidden = await request(app).get(`/api/guide-images/${id}`).set('Cookie', user.cookie);
    expect(hidden.status).toBe(404);

    await publish(admin.cookie, id);
    expect(
      (await request(app).get(`/api/guide-images/${id}`).set('Cookie', user.cookie)).status,
    ).toBe(200);
  });

  it('stops serving a screenshot to users as soon as a guide no longer shows it', async () => {
    const admin = await registerAdmin();
    const user = await registerUser('user@example.com');
    const id = await uploadAs(admin.cookie);
    await publish(admin.cookie, id);

    await save(admin.cookie, { expectedVersion: 1, steps: [step()] });

    expect(
      (await request(app).get(`/api/guide-images/${id}`).set('Cookie', user.cookie)).status,
    ).toBe(404);
  });

  it('does not show a screenshot through a guide of another exchange', async () => {
    const admin = await registerAdmin();
    const user = await registerUser('user@example.com');
    const id = await uploadAs(admin.cookie); // binance
    // A bybit guide cannot reference it (refused on save), and a binance one is what shows it.
    const refused = await save(
      admin.cookie,
      {
        expectedVersion: 0,
        steps: [step({ blocks: [{ id: 'b1', type: 'image', imageId: id, alt: 'x' }] })],
      },
      'bybit',
    );
    expect(refused.status).toBe(400);
    expect(
      (await request(app).get(`/api/guide-images/${id}`).set('Cookie', user.cookie)).status,
    ).toBe(404);
  });

  it('serves a JPEG as a JPEG', async () => {
    const admin = await registerAdmin();
    const id = await uploadAs(admin.cookie, JPEG, 'image/jpeg');
    const res = await request(app).get(`/api/guide-images/${id}`).set('Cookie', admin.cookie);
    expect(res.headers['content-type']).toBe('image/jpeg');
  });

  it.each(['a'.repeat(24), 'not-an-id', '123', '..%2f..%2fetc%2fpasswd'])(
    '404s for %s',
    async (id) => {
      const admin = await registerAdmin();
      const res = await request(app).get(`/api/guide-images/${id}`).set('Cookie', admin.cookie);
      expect(res.status).toBe(404);
    },
  );
});

/** `createdAt` is immutable through Mongoose on purpose, so age an image through the driver. */
const ageImage = (filter: { _id: string }, update: { $set: { createdAt: Date } }) =>
  GuideImageModel.collection.updateOne({ _id: new Types.ObjectId(filter._id) }, update);

/**
 * The audit write is fire-and-forget, so wait for it to land. Named by its actor: a write of the
 * previous test can land after its cleanup, and its action looks just like this one's.
 */
const auditEntry = (action: string, actorUserId: string) =>
  vi.waitFor(async () => {
    const entry = await AuditLogModel.findOne({ action, actorUserId });
    expect(entry).not.toBeNull();
    return entry!;
  });

describe('the admin guide routes for an admin without two-factor', () => {
  it('closes writing a guide and uploading a screenshot, and writes nothing', async () => {
    const weak = await registerAdminWithoutTwoFactor();

    const saved = await save(weak.cookie, { expectedVersion: 0, steps: [step()] });
    const uploaded = await upload(weak.cookie, PNG);

    for (const res of [saved, uploaded]) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('TWO_FACTOR_REQUIRED');
    }
    expect(await GuideModel.countDocuments()).toBe(0);
    expect(await GuideImageModel.countDocuments()).toBe(0);
  });
});
