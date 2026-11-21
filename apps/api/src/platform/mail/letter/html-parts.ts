import { escapeHtml } from '../escape-html.js';
import { PALETTE } from './email-palette.js';
import type { LetterAction, Line } from './letter.types.js';
import { COPY_THE_LINK } from './letter-words.js';

/**
 * The pieces of the letter in HTML, as a mail is built: layout tables with `role="presentation"`, every style inline in the
 * light colours, and a class on each coloured element for the dark and phone rules of `email-frame.ts`. Every text is escaped
 * here; nothing that comes in is markup.
 */
const LIGHT = PALETTE.light;

/** The system stack: a mail loads no web font (rule 30), and Gmail and Outlook would ignore one anyway. */
export const FONT = "font-family:Arial,'Segoe UI','Helvetica Neue',Helvetica,sans-serif;";

/**
 * A layout table: no borders, no spacing, read by no screen reader as a table. Tables and rows open on lines of their own, so
 * no line of a mail comes near the 998 characters SMTP allows.
 */
export const table = (inner: string, attributes = '', style = ''): string =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" ${attributes} style="border-collapse:collapse;${style}">\n${inner}\n</table>`;

/** One row of one cell. */
export const row = (inner: string, attributes = '', style = ''): string =>
  `<tr><td ${attributes} style="${style}">\n${inner}\n</td></tr>`;

/** The mail's own words, escaped, with every number isolated so a date or a count never flips inside Hebrew. */
const ownWords = (text: string): string =>
  text
    .split(/(\d[\d:.]*)/)
    .map((piece, index) =>
      index % 2 === 1 ? `<bdi>${escapeHtml(piece)}</bdi>` : escapeHtml(piece),
    )
    .join('');

/** A text that stays left to right and may break at any character (an address, a link). */
export const leftToRight = (text: string): string =>
  `<bdi dir="ltr" style="unicode-bidi:isolate;word-break:break-all;overflow-wrap:anywhere">${escapeHtml(text)}</bdi>`;

/** A paragraph's runs in HTML. A person's text (`strong`, `ltr`) is escaped and never split. */
export const words = (paragraph: Line): string =>
  paragraph
    .map((run) =>
      run.kind === 'strong'
        ? `<strong>${escapeHtml(run.text)}</strong>`
        : run.kind === 'ltr'
          ? leftToRight(run.text)
          : ownWords(run.text),
    )
    .join('');

/** A plain string of the mail's own words (a heading, a time line). */
export const ownText = (text: string): string => ownWords(text);

/** A paragraph of the letter: 16 px, line height 1.6. */
export const paragraphHtml = (inner: string): string =>
  `<p class="tx-ink" style="${FONT}margin:0 0 14px;font-size:16px;line-height:1.6;color:${LIGHT.ink}">${inner}</p>`;

/** A quieter line: the lines after the button and the footer, 13 px, muted. */
export const smallHtml = (inner: string, margin = '0 0 6px'): string =>
  `<p class="tx-mut" style="${FONT}margin:${margin};font-size:13px;line-height:1.55;color:${LIGHT.muted}">${inner}</p>`;

/** A time line: 14 px, bold, ink - it decides whether the link still works (rule 32). */
export const timeHtml = (text: string): string =>
  `<p class="tx-ink" style="${FONT}margin:0 0 6px;font-size:14px;line-height:1.55;font-weight:700;color:${LIGHT.ink}">${ownText(text)}</p>`;

/** The heading of the mail: the one `h1`, 24 px (22 on a phone). */
export const headingHtml = (text: string): string =>
  `<h1 class="tx-ink h1" style="${FONT}margin:0 0 16px;font-size:24px;line-height:1.3;font-weight:700;color:${LIGHT.ink}">${ownText(text)}</h1>`;

/** A note about money or positions: a bar on the start side, the serious zone's mark without an icon. */
export const noteHtml = (paragraph: Line): string =>
  table(
    row(
      `<p class="tx-ink" style="${FONT}margin:0;font-size:15px;line-height:1.6;color:${LIGHT.ink}">${words(paragraph)}</p>`,
      'class="bg-card2 bd-inkr"',
      `background-color:${LIGHT.card2};border-right:4px solid ${LIGHT.ink};padding:12px 16px`,
    ),
    'width="100%"',
    'width:100%;margin:0 0 16px',
  );

/** A link of the footer, 44 px high with its padding. */
export const footerLinkHtml = (label: string, url: string): string =>
  `<a class="tx-lnk" href="${escapeHtml(url)}" style="display:inline-block;padding:12px 6px;color:${LIGHT.link};text-decoration:underline">${escapeHtml(label)}</a>`;

/** A cell's rounded corners and its border follow each other only when the table's borders are separate. */
const BUTTON_TABLE = 'border-collapse:separate';

/** The button in a row of its own (a floated one made the text wrap beside it), at least 44 px high, and the link in full under it. */
export const actionHtml = (action: LetterAction): string => {
  const href = escapeHtml(action.url);
  const label = escapeHtml(action.label);
  const button =
    action.kind === 'primary'
      ? table(
          row(
            `<a class="tx-oncta" href="${href}" style="${FONT}display:inline-block;padding:12px 30px;font-size:16px;line-height:20px;font-weight:700;color:${LIGHT.onCta};text-decoration:none;text-align:center">${label}</a>`,
            `class="bg-cta bd-shelf" bgcolor="${LIGHT.cta}"`,
            `background-color:${LIGHT.cta};border-radius:999px;border-bottom:3px solid ${LIGHT.ctaShelf}`,
          ),
          'class="btn-w"',
          BUTTON_TABLE,
        )
      : table(
          row(
            `<a class="tx-ink" href="${href}" style="${FONT}display:inline-block;padding:12px 26px;font-size:16px;line-height:20px;font-weight:700;color:${LIGHT.ink};text-decoration:none;text-align:center">${label}</a>`,
            'class="bd-ink"',
            `border:2px solid ${LIGHT.ink};border-radius:999px`,
          ),
          'class="btn-w"',
          BUTTON_TABLE,
        );
  return [
    `<div style="margin:6px 0 0">${table(row(button, 'align="right"', 'padding:0;text-align:right'), 'width="100%"', 'width:100%')}</div>`,
    `<p class="tx-mut" style="${FONT}margin:14px 0 0;font-size:13px;line-height:1.55;color:${LIGHT.muted}">${escapeHtml(COPY_THE_LINK)}<br><span dir="ltr" style="unicode-bidi:isolate;display:inline-block;word-break:break-all;text-align:left">${href}</span></p>`,
    '<div style="height:14px;line-height:14px;font-size:1px">&nbsp;</div>',
  ].join('\n');
};
