import { describe, expect, it } from 'vitest';
import { RISK } from '../legal/risk.js';
import { RISK_SENTENCE, WHAT_HAPPENS_STEPS, startLabel } from './content.js';

describe('the words of the strategies pages', () => {
  it('says the first sentences of the risk disclosure, not words of its own: they move together', () => {
    expect(RISK.summary.startsWith(RISK_SENTENCE)).toBe(true);
  });

  it('names the strategy in the button of a row, with the visible words first', () => {
    expect(startLabel('ETH סווינג')).toBe('להתחיל לסחור באסטרטגיה ETH סווינג');
  });

  it('tells three steps of what pressing does, and says that a key that can withdraw is refused', () => {
    expect(WHAT_HAPPENS_STEPS).toHaveLength(3);
    expect(WHAT_HAPPENS_STEPS[1]).toContain('יידחה');
  });
});
