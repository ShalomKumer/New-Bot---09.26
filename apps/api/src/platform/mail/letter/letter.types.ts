/**
 * What one mail says, before it is put in the letter. A mail is content only: the letter in HTML (`email-frame.ts`) and its
 * plain-text twin (`text-frame.ts`) draw every mail the same way, so no mail leaves without its heading, its footer or its
 * escaping (`docs/design/emails.md`, rules 29 to 33). There is no field for markup: nothing a mail says can become HTML.
 */

/**
 * A piece of a line. `text` is the mail's own words, and a number in them is isolated so it never flips inside Hebrew;
 * `strong` is bold; `ltr` stays left to right and may break at any character (an address, a brand). A person's own text (a
 * name, an address) goes in `strong` or `ltr`.
 */
export interface Run {
  readonly kind: 'text' | 'strong' | 'ltr';
  readonly text: string;
}

/** One paragraph of a mail. */
export type Line = readonly Run[];

/** Or's two faces in a mail: happy for the welcome only, calm for a request or a change that may not be the owner's (rule 29). */
export type OrFace = 'happy' | 'calm';

/** The one button of a mail, with its link written in full under it (rule 31). */
export interface LetterAction {
  readonly label: string;
  /** An address on the site, or a path of it (`/forgot-password`) that the letter puts on the site's address. */
  readonly url: string;
  /** `primary` (orange) only where the mail asks for a step; `outline` for a remedy, an irreversible step or money. */
  readonly kind: 'primary' | 'outline';
}

/** A time line, always absolute and in Israel time, never a countdown (rule 32): until when the link works, or when it happened. */
export type LetterTime =
  | { readonly kind: 'until'; readonly at: Date }
  | { readonly kind: 'done'; readonly verb: string; readonly at: Date };

/** One mail, from the preheader to the footer's first line, in the order the letter shows it. */
export interface Letter {
  readonly to: string;
  /** The code's subject, unchanged; the letter keeps it on one line. */
  readonly subject: string;
  /** The sentence an inbox shows beside the subject. */
  readonly preheader: string;
  /** The heading, in the words of the act (rule 33). */
  readonly heading: string;
  /** The name the mail greets, or null for "שלום," alone, where the mail must name no one. */
  readonly greet: string | null;
  readonly lines: readonly Line[];
  /** Said about money or positions, in a bar of its own. */
  readonly note?: Line;
  readonly action?: LetterAction;
  /** The quieter lines after the button. */
  readonly after?: readonly Line[];
  readonly times: readonly LetterTime[];
  /** Why the person got the mail: the footer's first line. */
  readonly reason: string;
  readonly or: OrFace | null;
}
