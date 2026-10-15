import { describe, expect, it } from 'vitest';
import { AUDIT_ACTIONS } from '@app/shared';
import { ACTION_GROUPS, actionLabel, AUDIT_ACTION_LABELS, targetLabel } from './display.js';

describe('the words for the actions', () => {
  it('has words for every action of the list - each different from the others', () => {
    for (const action of AUDIT_ACTIONS) {
      expect(AUDIT_ACTION_LABELS[action].trim().length, action).toBeGreaterThan(0);
    }
    const words = AUDIT_ACTIONS.map((action) => AUDIT_ACTION_LABELS[action]);
    expect(new Set(words).size).toBe(words.length);
  });

  it('has no words for an action that is not on the list', () => {
    expect(Object.keys(AUDIT_ACTION_LABELS).sort()).toEqual([...AUDIT_ACTIONS].sort());
  });

  it('puts every action in exactly one group, in the order of the list', () => {
    const grouped = ACTION_GROUPS.flatMap((group) => group.actions);
    expect([...grouped].sort()).toEqual([...AUDIT_ACTIONS].sort());
    expect(new Set(grouped).size).toBe(grouped.length);
    for (const group of ACTION_GROUPS) {
      expect(group.actions.length, group.area).toBeGreaterThan(0);
      for (const action of group.actions) expect(action.startsWith(`${group.area}.`)).toBe(true);
      expect(group.actions).toEqual(AUDIT_ACTIONS.filter((a) => a.startsWith(`${group.area}.`)));
    }
  });

  it('shows an action it has no words for as it came - never hides it', () => {
    expect(actionLabel('auth.login')).toBe('כניסה');
    expect(actionLabel('newer.action')).toBe('newer.action');
    expect(actionLabel('')).toBe('');
    // A key of Object.prototype is not a label.
    expect(actionLabel('constructor')).toBe('constructor');
    expect(actionLabel('toString')).toBe('toString');
  });

  it('says what a target is, or shows the kind as it came', () => {
    expect(targetLabel('user')).toBe('משתמש');
    expect(targetLabel('mystery')).toBe('mystery');
    expect(targetLabel('constructor')).toBe('constructor');
  });
});
