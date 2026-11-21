import { describe, expect, it } from 'vitest';
import { handoffOf, handoffTo } from './focusHandoff.js';

describe('the focus handoff', () => {
  it('carries the id of the conversation through the router state, and reads it back', () => {
    expect(handoffOf(handoffTo('abc'))).toBe('abc');
  });

  it.each([
    undefined,
    null,
    'text',
    5,
    {},
    { focusThread: 3 },
    { focusThread: '' },
    { from: '/x' },
  ])('hands nothing over for a state that is not one: %j', (state) => {
    expect(handoffOf(state)).toBeNull();
  });
});
