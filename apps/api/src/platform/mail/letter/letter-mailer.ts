import type { Mailer } from '../mailer.js';
import type { Letter } from './letter.types.js';
import { readOrStills } from './or-stills.js';
import { renderLetter } from './render-letter.js';

/**
 * What the services send through: a mail as content (`Letter`), put in the letter here and handed to the mail provider. The
 * site's address comes from the environment once, in `app.ts`, so no service needs it for the footer.
 */
export interface LetterMailer {
  /** Delivers one mail. Rejects when the letter cannot be made or the provider fails; the caller decides if that matters. */
  send(letter: Letter): Promise<void>;
}

/**
 * Builds the letter mailer over a provider (the console in development, a memory in tests, a real one in production). Or's two
 * stills are read here, once: a missing picture stops the boot, never a person's mail.
 */
export const createLetterMailer = ({
  mailer,
  webAppUrl,
}: {
  readonly mailer: Mailer;
  readonly webAppUrl: string;
}): LetterMailer => {
  readOrStills();
  return {
    send: async (letter) => {
      await mailer.send(renderLetter(letter, { webAppUrl }));
    },
  };
};
