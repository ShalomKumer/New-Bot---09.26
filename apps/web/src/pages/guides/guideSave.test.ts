import { describe, expect, it } from 'vitest';
import type { GuideStep } from '@app/shared';
import { withStep } from './guideSave.js';

const step = (id: string, title = id): GuideStep => ({ id, title, blocks: [] });
const ids = (steps: readonly GuideStep[]): string[] => steps.map((s) => s.id);

describe('withStep', () => {
  it('puts the step in the place of the one that has its id, and leaves every other step as it was', () => {
    const saved = [step('a'), step('b'), step('c')];
    const edited = step('b', 'כותרת חדשה');

    const next = withStep(saved, edited);

    expect(ids(next)).toEqual(['a', 'b', 'c']);
    expect(next[1]).toBe(edited);
    expect(next[0]).toBe(saved[0]);
    expect(next[2]).toBe(saved[2]);
  });

  it('puts a step that is not in the guide yet after the last one', () => {
    expect(ids(withStep([step('a'), step('b')], step('new')))).toEqual(['a', 'b', 'new']);
    expect(ids(withStep([], step('new')))).toEqual(['new']);
  });

  it('keeps the order of the saved steps even when the step was moved and saved by someone else since it was opened', () => {
    // The id is what finds the step, never its place: another person's move does not send this edit to a wrong step.
    const savedNow = [step('b'), step('a'), step('c')];
    expect(ids(withStep(savedNow, step('a', 'ערוך')))).toEqual(['b', 'a', 'c']);
  });

  it('works on a copy, and the list it was given stays as it was', () => {
    const saved = [step('a'), step('b')];
    const next = withStep(saved, step('c'));
    expect(next).not.toBe(saved);
    expect(ids(saved)).toEqual(['a', 'b']);
  });
});
