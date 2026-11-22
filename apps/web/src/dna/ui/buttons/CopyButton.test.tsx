import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AnnouncerProvider } from '../../../contexts/AnnouncerContext.js';
import { CopyButton } from './CopyButton.js';

const mockClipboard = (writeText: ReturnType<typeof vi.fn>) => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
};

const announcement = () => document.querySelector('.sr-only[aria-live]');

const renderButton = () =>
  render(
    <AnnouncerProvider>
      <CopyButton value="s3cr3t" />
    </AnnouncerProvider>,
  );

describe('CopyButton (the DNA)', () => {
  it('copies the value, says so on the button, and tells a screen reader', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    mockClipboard(writeText);
    renderButton();

    await userEvent.click(screen.getByRole('button', { name: 'העתקה' }));

    expect(writeText).toHaveBeenCalledWith('s3cr3t');
    expect(await screen.findByRole('button', { name: 'הועתק' })).toBeInTheDocument();
    expect(announcement()).toHaveTextContent('הועתק ללוח');
  });

  it('says so when the browser refuses, on the button and to a screen reader', async () => {
    mockClipboard(vi.fn().mockRejectedValue(new Error('denied')));
    renderButton();

    await userEvent.click(screen.getByRole('button', { name: 'העתקה' }));

    expect(await screen.findByRole('button', { name: 'ההעתקה נכשלה' })).toBeInTheDocument();
    expect(announcement()).toHaveTextContent('ההעתקה נכשלה');
  });

  it('is an outline button with an icon that is not read, and goes back to its first word after a moment', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockClipboard(vi.fn().mockResolvedValue(undefined));
    renderButton();
    const button = screen.getByRole('button', { name: 'העתקה' });

    expect(button.className).not.toMatch(/\bbg-(cta|danger)\b/);
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');

    await userEvent.click(button);
    expect(await screen.findByRole('button', { name: 'הועתק' })).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(screen.getByRole('button', { name: 'העתקה' })).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('puts what it copies in its name, after the visible word, when the page has more than one', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    mockClipboard(writeText);
    render(
      <AnnouncerProvider>
        <CopyButton value="s3cr3t" subject="הסוד" />
      </AnnouncerProvider>,
    );

    // The name still starts with the label on the button, so it contains it (WCAG 2.5.3).
    const button = screen.getByRole('button', { name: 'העתקה: הסוד' });
    expect(button).toHaveTextContent('העתקה');

    await userEvent.click(button);

    expect(await screen.findByRole('button', { name: 'הועתק: הסוד' })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith('s3cr3t');
    // A screen reader hears what was copied, since the page has two buttons.
    expect(announcement()).toHaveTextContent('הועתק ללוח: הסוד');
  });
});
