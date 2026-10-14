import { describe, expect, it } from 'vitest';
import { AUDIT_ACTIONS, auditActionSchema, auditOutcomeSchema } from './audit.js';

describe('AUDIT_ACTIONS', () => {
  it('lists each action once', () => {
    expect(new Set(AUDIT_ACTIONS).size).toBe(AUDIT_ACTIONS.length);
  });

  it('is kept in order, so a new action has one obvious place', () => {
    expect([...AUDIT_ACTIONS]).toEqual([...AUDIT_ACTIONS].sort());
  });

  it('names every action area.verb in lower case, the shape the log writes', () => {
    for (const action of AUDIT_ACTIONS) {
      expect(action).toMatch(/^[a-z]+\.[a-z_]+$/);
    }
  });

  it('is what the schema accepts - and nothing else', () => {
    for (const action of AUDIT_ACTIONS)
      expect(auditActionSchema.safeParse(action).success).toBe(true);
    for (const wrong of ['', 'auth', 'AUTH.LOGIN', 'auth.login ', 'auth.nothing', '$ne', 'a.b']) {
      expect(auditActionSchema.safeParse(wrong).success).toBe(false);
    }
  });
});

describe('auditOutcomeSchema', () => {
  it('knows success and failure', () => {
    expect(auditOutcomeSchema.safeParse('success').success).toBe(true);
    expect(auditOutcomeSchema.safeParse('failure').success).toBe(true);
    expect(auditOutcomeSchema.safeParse('Failure').success).toBe(false);
    expect(auditOutcomeSchema.safeParse('').success).toBe(false);
  });
});
