import { describe, expect, it, vi } from 'vitest';
import { createMemoryMailer } from '../mailer.js';
import { createLetterMailer } from './letter-mailer.js';

// As if the deploy had left apps/api/assets/mail/ behind: reading a still fails.
vi.mock('./or-stills.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./or-stills.js')>()),
  readOrStills: vi.fn(() => {
    throw new Error("ENOENT: no such file or directory, open '.../assets/mail/or-calm.png'");
  }),
}));

describe('createLetterMailer at boot', () => {
  it("fails when Or's stills cannot be read, before any mail is asked for", () => {
    expect(() =>
      createLetterMailer({ mailer: createMemoryMailer(), webAppUrl: 'http://localhost:5173' }),
    ).toThrow('ENOENT');
  });
});
