import { describe, expect, it } from 'vitest';
import { EMPTY_REGION_TAKES_ITS_GAP_BACK, PANEL_COLUMN } from './panelLayout.js';

describe('the spacing of the control panel', () => {
  it('takes back exactly the gap the column leaves: the empty region of notes must leave no hole and pull nothing up', () => {
    const gap = /\bgap-(\d+(?:\.\d+)?)\b/.exec(PANEL_COLUMN)?.[1];
    const taken = /\bempty:-mb-(\d+(?:\.\d+)?)\b/.exec(EMPTY_REGION_TAKES_ITS_GAP_BACK)?.[1];

    expect(gap).toBeDefined();
    expect(taken).toBe(gap);
  });
});
