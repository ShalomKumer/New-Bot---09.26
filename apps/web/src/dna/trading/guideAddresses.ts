/** A piece of a guide paragraph: running text, or a network address that stands alone on its line. */
export type ParagraphPart =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'address'; readonly value: string };

/** One octet of an IPv4 address: 0 to 255, with no leading zero. */
const OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';

/** A whole line that is one IPv4 address in dotted form: nothing before it, after it, or beside it. */
const ADDRESS_LINE = new RegExp(`^${OCTET}(?:\\.${OCTET}){3}$`);

/**
 * Cuts a paragraph into running text and the addresses that stand alone on a line. The guide writes a value a person must type or paste
 * on a line of its own, so only such a line becomes an address (a copy button goes beside it); an address inside a sentence stays text.
 * The spaces around an address are not part of it, and the text on each side is kept as it was written, line breaks included.
 */
export const splitAddresses = (text: string): readonly ParagraphPart[] => {
  const parts: ParagraphPart[] = [];
  let pending: string[] = [];

  /** Closes the run of text lines gathered so far. */
  const flush = () => {
    if (pending.length === 0) return;
    parts.push({ kind: 'text', text: pending.join('\n') });
    pending = [];
  };

  for (const line of text.split(/\r?\n/)) {
    const candidate = line.trim();
    if (ADDRESS_LINE.test(candidate)) {
      flush();
      parts.push({ kind: 'address', value: candidate });
    } else {
      pending.push(line);
    }
  }
  flush();
  return parts;
};
