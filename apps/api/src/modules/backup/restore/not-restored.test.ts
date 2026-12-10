import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import '../../../platform/db/models.js';
import { PERSONAL_DATA_MAP } from '../../account/data-export/personal-data-map.js';
import { NOT_RESTORED, notRestoredCollections } from './not-restored.js';

describe('what a restore leaves out', () => {
  it('names only models that exist, each with a reason', () => {
    for (const [model, why] of Object.entries(NOT_RESTORED)) {
      expect(mongoose.models[model], model).toBeDefined();
      expect(why.length, model).toBeGreaterThan(10);
    }
    expect(notRestoredCollections().size).toBe(Object.keys(NOT_RESTORED).length);
  });

  it('holds every email-link collection of the personal-data map: a new single-use link is decided here, not forgotten', () => {
    const links = Object.entries(PERSONAL_DATA_MAP)
      .filter(([, rule]) => rule.kind === 'person' && rule.section === 'emailLinks')
      .map(([model]) => model);
    expect(links.length).toBeGreaterThan(0);
    for (const model of links) expect(Object.keys(NOT_RESTORED), model).toContain(model);
  });

  it('holds the sign-ins and the short-lived proofs, and not what the engine owes (a mail not yet sent is restored)', () => {
    for (const model of [
      'RefreshSession',
      'TwoFactorChallenge',
      'AddPasswordGrant',
      'AddressClaim',
    ]) {
      expect(Object.keys(NOT_RESTORED), model).toContain(model);
    }
    for (const model of [
      'User',
      'Connection',
      'Order',
      'Consent',
      'AuditLog',
      'MailOutbox',
      'ClosedAccount',
    ]) {
      expect(Object.keys(NOT_RESTORED), model).not.toContain(model);
    }
  });
});
