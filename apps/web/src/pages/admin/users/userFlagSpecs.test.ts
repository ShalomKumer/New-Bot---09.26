import { describe, expect, it } from 'vitest';
import { sampleAdminUser } from '../../../test/fakeAdminUsersClient.js';
import { STATUS_KINDS, userFlagsOf } from './userFlagSpecs.js';

describe('userFlagsOf', () => {
  it('says nothing for an active, verified account that accepted the documents', () => {
    expect(userFlagsOf(sampleAdminUser())).toEqual([]);
  });

  it('flags what is out of the ordinary, in a fixed order, each with words', () => {
    const flags = userFlagsOf(
      sampleAdminUser({
        status: 'suspended',
        role: 'admin',
        emailVerified: false,
        twoFactorEnabled: true,
        legalCurrent: false,
      }),
    );

    expect(flags.map((flag) => flag.key)).toEqual([
      'status',
      'admin',
      'email',
      'two-factor',
      'legal',
    ]);
    expect(flags.every((flag) => flag.text.length > 0)).toBe(true);
  });

  it('weighs the state of the account: suspended is a problem, closing is to be noticed, active is in order', () => {
    expect(STATUS_KINDS).toEqual({ active: 'ok', suspended: 'problem', closing: 'notice' });
    expect(userFlagsOf(sampleAdminUser({ status: 'suspended' }))[0]?.kind).toBe('problem');
    expect(userFlagsOf(sampleAdminUser({ status: 'closing' }))[0]?.kind).toBe('notice');
  });

  it('never makes a problem lighter than a notice, and gives a quiet fact its own icon', () => {
    const flags = userFlagsOf(sampleAdminUser({ role: 'admin', twoFactorEnabled: true }));

    expect(flags.map((flag) => [flag.kind, flag.icon])).toEqual([
      ['quiet', 'user'],
      ['quiet', 'shield'],
    ]);
  });
});
