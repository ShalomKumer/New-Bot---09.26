import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AnnouncerProvider } from '../../contexts/AnnouncerContext.js';
import { BackupCodesPanel, backupCodesFile } from './BackupCodesPanel.js';

const CODES = Array.from({ length: 10 }, (_, i) => `abcd${i}-fghj${i}`);
const announcement = () => document.querySelector('.sr-only[aria-live]');

describe('BackupCodesPanel', () => {
  it('takes the focus when it appears, so a screen reader is told where the codes are', () => {
    render(
      <AnnouncerProvider>
        <BackupCodesPanel codes={CODES} onDone={vi.fn()} />
      </AnnouncerProvider>,
    );

    expect(screen.getByRole('heading', { name: 'קודי הגיבוי שלכם' })).toHaveFocus();
    expect(announcement()).toHaveTextContent('');
  });

  it('says so when it cannot take the focus - the person went to another tab while the codes were made', () => {
    render(
      <AnnouncerProvider>
        <div hidden>
          <BackupCodesPanel codes={CODES} onDone={vi.fn()} />
        </div>
      </AnnouncerProvider>,
    );

    expect(announcement()).toHaveTextContent('קודי הגיבוי מוכנים, בלשונית "אבטחה"');
  });

  it('is the ten codes in a list, and one button that says they were kept', () => {
    const onDone = vi.fn();
    render(
      <AnnouncerProvider>
        <BackupCodesPanel codes={CODES} onDone={onDone} />
      </AnnouncerProvider>,
    );

    expect(screen.getByRole('list', { name: 'קודי הגיבוי שלכם' }).children).toHaveLength(10);
    screen.getByRole('button', { name: 'שמרתי אותם' }).click();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('writes a file of the codes and nothing about the account', () => {
    const file = backupCodesFile(CODES);

    expect(file).toContain(CODES[0]);
    expect(file).not.toMatch(/@/);
  });
});
