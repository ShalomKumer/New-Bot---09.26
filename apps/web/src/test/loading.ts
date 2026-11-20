import { act, screen, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

/** The status the DNA's loading state shows: it has no name of its own, its word is its text. */
export const loadingStatus = () => screen.queryByText('טוען', { selector: '[role="status"]' });

/**
 * Waits until the DNA's loading state is gone. The word arrives a tick after the status region does, so one tick is let pass first: a load
 * that finishes before it never shows the word, and a check made at once would pass before the word ever came.
 */
export const waitForLoaded = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  await waitFor(() => expect(loadingStatus()).not.toBeInTheDocument());
};
