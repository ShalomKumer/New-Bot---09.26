import { screen, waitFor } from '@testing-library/react';
import { expect } from 'vitest';
import { LOADING_WORD } from '../dna/system/loadingWords.js';

/**
 * Waits until the loading screen of the DNA has told a screen reader its one word, in a status region of its own (the region is on the
 * page before the word is, so a reader announces the change). The old loading screen was a status region with a name; this one has text.
 */
export const waitForLoadingWord = (): Promise<void> =>
  waitFor(() =>
    expect(
      screen.getAllByRole('status').some((region) => region.textContent === LOADING_WORD),
    ).toBe(true),
  );
