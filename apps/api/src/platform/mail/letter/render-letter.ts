import type { OutgoingEmail } from '../mailer.js';
import { emailFrame, type FooterLinks } from './email-frame.js';
import type { Letter, LetterAction } from './letter.types.js';
import { CONTACT_LINK, PRIVACY_LINK } from './letter-words.js';
import { orStill } from './or-stills.js';
import { singleLine } from './runs.js';
import { textFrame } from './text-frame.js';

/** The site a mail belongs to: its links go there and nowhere else. */
export interface MailSite {
  /** `WEB_APP_URL`, from the environment. */
  readonly webAppUrl: string;
}

/** Thrown when a mail's button would lead anywhere but the site itself: a mistake in a mail, refused before it is sent. */
export class LetterLinkError extends Error {
  constructor() {
    super('A mail may only link to the site itself');
    this.name = 'LetterLinkError';
  }
}

/** The origin of an address, or null when it is not one. */
const originOf = (url: string): string | null => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/**
 * The button's link in full: a path of the site (`/forgot-password`) is put on the site's address, and an address must be
 * the site's own - anything else is refused.
 */
const onSite = (action: LetterAction, root: string): LetterAction => {
  const url = action.url.startsWith('/') ? `${root}${action.url}` : action.url;
  const siteOrigin = originOf(root);
  if (siteOrigin === null || originOf(url) !== siteOrigin) throw new LetterLinkError();
  return { ...action, url };
};

/**
 * Puts one mail in the letter: the HTML, its plain-text twin and Or's picture, if the mail has one. The subject and the name
 * it greets are kept on one line, and a button that would lead off the site is refused (rule 30: every link goes straight to
 * the site), so a mistake in a mail fails loudly instead of sending a stranger's link.
 */
export const renderLetter = (letter: Letter, site: MailSite): OutgoingEmail => {
  const root = site.webAppUrl.replace(/\/+$/, '');
  const kept: Letter = {
    ...letter,
    subject: singleLine(letter.subject),
    greet: letter.greet === null ? null : singleLine(letter.greet),
    ...(letter.action === undefined ? {} : { action: onSite(letter.action, root) }),
  };
  const links: FooterLinks = {
    privacy: { label: PRIVACY_LINK.label, url: `${root}${PRIVACY_LINK.path}` },
    contact: { label: CONTACT_LINK.label, url: `${root}${CONTACT_LINK.path}` },
  };
  const still = kept.or === null ? null : orStill(kept.or);
  return {
    to: kept.to,
    subject: kept.subject,
    text: textFrame(kept, links),
    html: emailFrame(kept, links, still === null ? null : still.cid),
    ...(still === null ? {} : { images: [still] }),
  };
};
