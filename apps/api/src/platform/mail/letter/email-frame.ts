import { escapeHtml } from '../escape-html.js';
import { PALETTE } from './email-palette.js';
import {
  actionHtml,
  FONT,
  footerLinkHtml,
  headingHtml,
  noteHtml,
  paragraphHtml,
  row,
  smallHtml,
  table,
  timeHtml,
  words,
} from './html-parts.js';
import { timeLineOf } from './israel-time.js';
import type { Letter } from './letter.types.js';
import { greetingOf, NEVER_ASKED, OPERATOR_DETAILS, SITE_NAME } from './letter-words.js';
import { OR_SHOWN } from './or-stills.js';

/** Where the footer's two links go, on the site itself. */
export interface FooterLinks {
  readonly privacy: { readonly label: string; readonly url: string };
  readonly contact: { readonly label: string; readonly url: string };
}

const { light: LIGHT, dark: DARK } = PALETTE;

/**
 * The dark colours, where a client honours `prefers-color-scheme`, and the phone rules under 480 px. A client that drops the
 * `<style>` keeps the light letter of the inline styles. No rule removes a link's focus style: a client shows its own.
 */
const STYLE = [
  '@media (prefers-color-scheme: dark) {',
  `  .bg-card { background-color: ${DARK.card} !important; }`,
  `  .bg-card2 { background-color: ${DARK.card2} !important; }`,
  `  .bg-cta { background-color: ${DARK.cta} !important; }`,
  `  .tx-ink { color: ${DARK.ink} !important; }`,
  `  .tx-mut { color: ${DARK.muted} !important; }`,
  `  .tx-lnk { color: ${DARK.link} !important; }`,
  `  .tx-oncta { color: ${DARK.onCta} !important; }`,
  `  .bd-line { border-color: ${DARK.line} !important; }`,
  `  .bd-shelf { border-bottom-color: ${DARK.ctaShelf} !important; }`,
  `  .bd-ink { border-color: ${DARK.ink} !important; }`,
  `  .bd-inkr { border-right-color: ${DARK.ink} !important; }`,
  `  .bd-brand { border-top-color: ${DARK.brand} !important; }`,
  '}',
  '@media (max-width: 480px) {',
  '  .pad { padding-left: 20px !important; padding-right: 20px !important; }',
  '  .h1 { font-size: 22px !important; }',
  '  .btn-w { width: 100% !important; }',
  '  .btn-w a { display: block !important; }',
  `  .or-img { width: ${String(OR_SHOWN.phoneWidth)}px !important; height: auto !important; }`,
  '}',
].join('\n');

/** The sentence an inbox shows beside the subject, hidden in the letter itself (never "view in browser"). */
const preheaderHtml = (text: string): string =>
  `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;opacity:0">${escapeHtml(text)}${'&zwnj;&nbsp;'.repeat(40)}</div>`;

/** The site's name on the start side and Or on the end side, its feet behind the rule; the picture is decoration (`alt=""`). */
const letterheadHtml = (orCid: string | null): string => {
  const or =
    orCid === null
      ? ''
      : `<img class="or-img" src="cid:${escapeHtml(orCid)}" alt="" width="${String(OR_SHOWN.width)}" height="${String(OR_SHOWN.height)}" style="display:block;border:0;width:${String(OR_SHOWN.width)}px;height:auto">`;
  const head = table(
    `<tr><td width="100%" valign="bottom" style="padding:0 0 12px;text-align:right"><p class="tx-lnk" style="${FONT}margin:0;font-size:18px;line-height:1.3;font-weight:700;color:${LIGHT.link}">${escapeHtml(SITE_NAME)}</p></td>\n` +
      `<td valign="bottom" align="left" style="padding:0;text-align:left">${or}</td></tr>`,
    'width="100%"',
    'width:100%',
  );
  return row(head, 'class="pad"', 'padding:18px 32px 0');
};

/** The 4 px green rule across the column. */
const RULE = row(
  '&nbsp;',
  'class="bd-brand"',
  `padding:0;height:0;line-height:0;font-size:0;border-top:4px solid ${LIGHT.brand}`,
);

/** The body: the heading, the greeting, the text, the note, the button, the lines after it and the time lines. */
const bodyHtml = (letter: Letter): string =>
  [
    headingHtml(letter.heading),
    paragraphHtml(escapeHtml(greetingOf(letter.greet))),
    ...letter.lines.map((paragraph) => paragraphHtml(words(paragraph))),
    letter.note === undefined ? '' : noteHtml(letter.note),
    letter.action === undefined ? '' : actionHtml(letter.action),
    ...(letter.after ?? []).map((paragraph) => smallHtml(words(paragraph))),
    ...letter.times.map((time) => timeHtml(timeLineOf(time))),
  ]
    .filter((part) => part !== '')
    .join('\n');

/** The same footer in every mail (rule 33): why it came, what we never ask, the policy and contact, and the operator. */
const footerHtml = (reason: string, links: FooterLinks): string =>
  [
    smallHtml(escapeHtml(reason)),
    smallHtml(escapeHtml(NEVER_ASKED)),
    smallHtml(
      `${footerLinkHtml(links.privacy.label, links.privacy.url)}<span aria-hidden="true">·</span>${footerLinkHtml(links.contact.label, links.contact.url)}`,
      '0',
    ),
    // The same words as OPERATOR_LINE, its dot hidden from a screen reader like the one between the links.
    smallHtml(
      `${escapeHtml(SITE_NAME)}<span aria-hidden="true"> · </span>${escapeHtml(OPERATOR_DETAILS)}`,
      '0',
    ),
  ].join('\n');

/**
 * The letter in HTML (`docs/design/emails.md`, "The letter, from the top"): a whole document in Hebrew, right to left, with its
 * title, a 600 px column on a white sheet, and the picture of Or by `cid` only.
 */
export const emailFrame = (letter: Letter, links: FooterLinks, orCid: string | null): string => {
  const column = table(
    [
      letterheadHtml(orCid),
      RULE,
      row(bodyHtml(letter), 'class="pad"', 'padding:24px 32px 8px;text-align:right'),
      row(
        footerHtml(letter.reason, links),
        'class="pad bd-line"',
        `padding:12px 32px 24px;border-top:1px solid ${LIGHT.line};text-align:right`,
      ),
    ].join('\n'),
    'width="100%"',
    'max-width:600px;width:100%',
  );
  return [
    '<!doctype html>',
    '<html lang="he" dir="rtl">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="color-scheme" content="light dark">',
    '<meta name="supported-color-schemes" content="light dark">',
    `<title>${escapeHtml(letter.subject)}</title>`,
    `<style>\n${STYLE}\n</style>`,
    '</head>',
    `<body class="bg-card" style="margin:0;padding:0;background-color:${LIGHT.card}">`,
    preheaderHtml(letter.preheader),
    table(
      row(
        column,
        `align="center" class="bg-card" bgcolor="${LIGHT.card}"`,
        `background-color:${LIGHT.card};padding:0`,
      ),
      'width="100%"',
      'width:100%',
    ),
    '</body>',
    '</html>',
  ].join('\n');
};
