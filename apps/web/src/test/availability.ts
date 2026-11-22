import { expect } from 'vitest';

/**
 * A `Button` that cannot be used right now is `aria-disabled`, not `disabled` (it keeps focus, see
 * `dna/ui/buttons/Button.tsx`), so jest-dom's `toBeDisabled` does not see it. These say what is meant.
 */
export const expectUnavailable = (element: HTMLElement): void => {
  expect(element).toHaveAttribute('aria-disabled', 'true');
};

export const expectAvailable = (element: HTMLElement): void => {
  expect(element).not.toHaveAttribute('aria-disabled', 'true');
  expect(element).toBeEnabled();
};

/**
 * A form holds its fields while it submits with `readOnly`, never `disabled`: a field that becomes
 * disabled can lose the focus the user is typing in. So a held field is still enabled, and focusable.
 */
export const expectFieldLocked = (element: HTMLElement): void => {
  expect(element).toHaveAttribute('readonly');
  expect(element).toBeEnabled();
};

export const expectFieldOpen = (element: HTMLElement): void => {
  expect(element).not.toHaveAttribute('readonly');
  expect(element).toBeEnabled();
};
