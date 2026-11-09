import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderApp } from '../../test/render.js';
import { CopyButton } from './CopyButton.js';

const mockClipboard = (writeText: ReturnType<typeof vi.fn>) => {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
};

const announcement = () => document.querySelector('.sr-only[aria-live]');

describe('CopyButton', () => {
  it('copies the value and shows confirmation', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    mockClipboard(writeText);
    renderApp(<CopyButton value="s3cr3t" />);

    await userEvent.click(screen.getByRole('button', { name: 'העתקה' }));

    expect(writeText).toHaveBeenCalledWith('s3cr3t');
    expect(await screen.findByRole('button', { name: 'הועתק' })).toBeInTheDocument();
    // The label changes under the user's focus, which a screen reader does not speak: say it.
    expect(announcement()).toHaveTextContent('הועתק ללוח');
  });

  it('shows a failure state when the clipboard write is rejected', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    mockClipboard(writeText);
    renderApp(<CopyButton value="s3cr3t" />);

    await userEvent.click(screen.getByRole('button', { name: 'העתקה' }));

    expect(await screen.findByRole('button', { name: 'ההעתקה נכשלה' })).toBeInTheDocument();
    expect(announcement()).toHaveTextContent('ההעתקה נכשלה');
  });
});
