import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ALERT_PLACEHOLDERS, buildAlertMessage, webhookAlertSchema } from '@app/shared';
import { AnnouncerProvider } from '../../contexts/AnnouncerContext.js';
import { AlertMessageBox } from './AlertMessageBox.js';

const KEY = 'ichimoku-ada-usdt-4h';
const SECRET = 'k3J9xQ2mZ8vB1nL5pR7tY4wA6cE0dFgH';

const renderBox = () =>
  render(
    <AnnouncerProvider>
      <AlertMessageBox strategyKey={KEY} secret={SECRET} copySubject="ההודעה" />
    </AnnouncerProvider>,
  );

describe('AlertMessageBox', () => {
  it('shows the message the shared schema builds, left to right', () => {
    const { container } = renderBox();

    const pre = container.querySelector('pre')!;
    expect(pre).toHaveAttribute('dir', 'ltr');
    expect(pre.textContent).toBe(buildAlertMessage(KEY, SECRET));
  });

  it('shows a message the intake accepts once TradingView has filled in its placeholders', () => {
    const { container } = renderBox();
    const shown = container.querySelector('pre')!.textContent ?? '';

    const filled = shown
      .replace(ALERT_PLACEHOLDERS.action, 'buy')
      .replace(ALERT_PLACEHOLDERS.ticker, 'ADAUSDT')
      .replace(ALERT_PLACEHOLDERS.price, '0.45120')
      .replace(ALERT_PLACEHOLDERS.time, '2026-11-22T10:00:05Z');

    expect(webhookAlertSchema.parse(JSON.parse(filled))).toMatchObject({
      key: KEY,
      secret: SECRET,
    });
  });

  it('copies the whole message, and the button says what it copies', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderBox();

    await userEvent.click(screen.getByRole('button', { name: 'העתקה: ההודעה' }));

    expect(writeText).toHaveBeenCalledWith(buildAlertMessage(KEY, SECRET));
  });

  it('keeps nothing on the device: no storage is written', () => {
    const local = vi.spyOn(Storage.prototype, 'setItem');
    renderBox();

    expect(local).not.toHaveBeenCalled();
    local.mockRestore();
  });
});
