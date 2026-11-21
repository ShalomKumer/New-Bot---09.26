/**
 * The colours of the letter in both themes: the DNA's tokens (`docs/design.md`) as a mail needs them, written out because a
 * mail cannot read the site's CSS. Light is inline on every element; dark comes from a `prefers-color-scheme` rule over the
 * classes in `email-frame.ts`, where a client honours it. The contrast of every pair a mail uses is tested.
 */
export interface MailColours {
  /** The sheet the letter is written on. */
  readonly card: string;
  /** The bar of a note. */
  readonly card2: string;
  readonly ink: string;
  readonly muted: string;
  /** The footer's thin line. */
  readonly line: string;
  /** The 4 px rule under the letterhead. */
  readonly brand: string;
  /** The site's name and the footer's links. */
  readonly link: string;
  /** The orange button, its label and the darker shelf under it. */
  readonly cta: string;
  readonly onCta: string;
  readonly ctaShelf: string;
}

/** The letter's colours in the two themes, measured in `email-palette.test.ts`. */
export const PALETTE: { readonly light: MailColours; readonly dark: MailColours } = {
  light: {
    card: '#FFFFFF',
    card2: '#F3F4EE',
    ink: '#16271D',
    muted: '#55615A',
    line: '#DCE0D3',
    brand: '#1F6B45',
    link: '#1F6B45',
    cta: '#F06A2A',
    onCta: '#16271D',
    ctaShelf: '#B9481A',
  },
  dark: {
    card: '#1B241E',
    card2: '#232E26',
    ink: '#ECEFE8',
    muted: '#A9B3A8',
    line: '#2C3830',
    brand: '#6CCB94',
    link: '#7FD6A3',
    cta: '#FF8549',
    onCta: '#1A0C04',
    ctaShelf: '#A8461C',
  },
};
