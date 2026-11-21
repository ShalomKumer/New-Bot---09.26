import type { FooterLinks } from './email-frame.js';
import { timeLineOf } from './israel-time.js';
import type { Letter } from './letter.types.js';
import { greetingOf, NEVER_ASKED, OPERATOR_LINE, SITE_NAME } from './letter-words.js';
import { plainOf } from './runs.js';

/**
 * The plain-text twin of the letter (`docs/design/emails.md`, "The plain-text twin"): the same order and the same words, the
 * button's label with its link on a line of its own (a client makes it clickable), then `--` and the footer with both links
 * written out. No markup and no line of signs - a screen reader reads every sign.
 */
export const textFrame = (letter: Letter, links: FooterLinks): string => {
  const lines: string[] = [SITE_NAME, '', letter.heading, '', greetingOf(letter.greet), ''];
  for (const paragraph of letter.lines) lines.push(plainOf(paragraph), '');
  if (letter.note !== undefined) lines.push(plainOf(letter.note), '');
  if (letter.action !== undefined) lines.push(`${letter.action.label}:`, letter.action.url, '');
  const after = letter.after ?? [];
  for (const paragraph of after) lines.push(plainOf(paragraph));
  if (after.length > 0) lines.push('');
  for (const time of letter.times) lines.push(timeLineOf(time));
  lines.push(
    '',
    '--',
    letter.reason,
    NEVER_ASKED,
    `${links.privacy.label}: ${links.privacy.url}`,
    `${links.contact.label}: ${links.contact.url}`,
    OPERATOR_LINE,
  );
  return lines.join('\n');
};
