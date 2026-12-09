import { describe, expect, it } from 'vitest';
import { acceptedLegalFlags, useMemoryMongo } from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { UserModel } from '../user.model.js';
import { revokeAdmin } from './revoke-admin.js';

useMemoryMongo();

/** An account that can act as an admin: the role, an active status and two-factor on (without it every admin route is closed). */
const makeAdmin = (email: string, overrides: Record<string, unknown> = {}) =>
  UserModel.create({
    email,
    displayName: email,
    googleId: `google-${email}`,
    emailVerified: true,
    role: 'admin',
    twoFactorEnabled: true,
    ...acceptedLegalFlags(),
    ...overrides,
  });

const roleOf = async (email: string) => (await UserModel.findOne({ email }).lean())?.role;

describe('revokeAdmin', () => {
  it('turns an admin back into a person, while another admin who can act remains', async () => {
    await makeAdmin('keeps@example.com');
    await makeAdmin('leaves@example.com');

    const outcome = await revokeAdmin('leaves@example.com');

    expect(outcome).toEqual({ kind: 'revoked' });
    expect(await roleOf('leaves@example.com')).toBe('user');
    expect(await roleOf('keeps@example.com')).toBe('admin');
  });

  it('writes the change to the security log, under the account that lost the role, with the way it was done', async () => {
    await makeAdmin('keeps@example.com');
    const leaving = await makeAdmin('leaves@example.com');

    await revokeAdmin('leaves@example.com');

    const entry = await AuditLogModel.findOne({ action: 'admin.role_revoked' }).lean();
    expect(entry?.targetId).toBe(leaving._id.toString());
    expect(entry?.metadata).toEqual({ via: 'operator_script' });
    expect(JSON.stringify(entry)).not.toContain('leaves@example.com');
  });

  it('refuses to remove the last admin who can act, and changes nothing', async () => {
    await makeAdmin('only@example.com');

    expect(await revokeAdmin('only@example.com')).toEqual({ kind: 'last_admin' });
    expect(await roleOf('only@example.com')).toBe('admin');
    expect(await AuditLogModel.countDocuments({ action: 'admin.role_revoked' })).toBe(0);
  });

  it.each([
    ['is suspended', { status: 'suspended' }],
    ['has an address nobody verified', { emailVerified: false }],
    ['has no two-factor, so every admin route is closed to it', { twoFactorEnabled: false }],
  ])('does not count another admin who %s as one who can act', async (_name, overrides) => {
    await makeAdmin('cannot@example.com', overrides);
    await makeAdmin('leaves@example.com');

    expect(await revokeAdmin('leaves@example.com')).toEqual({ kind: 'last_admin' });
    expect(await roleOf('leaves@example.com')).toBe('admin');
  });

  it('removes an admin who cannot act, while one who can act remains', async () => {
    await makeAdmin('keeps@example.com');
    await makeAdmin('without-two-factor@example.com', { twoFactorEnabled: false });

    expect(await revokeAdmin('without-two-factor@example.com')).toEqual({ kind: 'revoked' });
    expect(await roleOf('without-two-factor@example.com')).toBe('user');
  });

  it('says so when the account is not an admin, and leaves it as it is', async () => {
    await makeAdmin('keeps@example.com');
    await UserModel.create({
      email: 'person@example.com',
      displayName: 'Person',
      googleId: 'google-person',
      emailVerified: true,
      ...acceptedLegalFlags(),
    });

    expect(await revokeAdmin('person@example.com')).toEqual({ kind: 'not_admin' });
    expect(await roleOf('person@example.com')).toBe('user');
    expect(await AuditLogModel.countDocuments({ action: 'admin.role_revoked' })).toBe(0);
  });

  it('says so when no account has that address', async () => {
    await makeAdmin('keeps@example.com');

    expect(await revokeAdmin('nobody@example.com')).toEqual({ kind: 'not_found' });
  });

  it('finds the account whatever the case of the address', async () => {
    await makeAdmin('keeps@example.com');
    await makeAdmin('leaves@example.com');

    expect(await revokeAdmin('Leaves@Example.com')).toEqual({ kind: 'revoked' });
    expect(await roleOf('leaves@example.com')).toBe('user');
  });

  it('does not count a person with the role of a user as an admin who can act', async () => {
    await makeAdmin('only@example.com');
    await UserModel.create({
      email: 'person@example.com',
      displayName: 'Person',
      googleId: 'google-person',
      emailVerified: true,
      twoFactorEnabled: true,
      ...acceptedLegalFlags(),
    });

    expect(await revokeAdmin('only@example.com')).toEqual({ kind: 'last_admin' });
  });
});
