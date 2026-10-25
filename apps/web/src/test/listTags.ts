/** A list's opening tag in a source file: the text of the tag and the line it starts on. */
export interface ListTag {
  readonly text: string;
  readonly line: number;
}

/**
 * Where the opening tag that starts at `from` ends: the first `>` outside a `{...}` expression and outside quotes. A string
 * inside an expression is skipped whole, so a brace or a `>` in it counts for nothing.
 */
const endOfTag = (source: string, from: number): number => {
  let depth = 0;
  let quote: string | null = null;
  for (let i = from; i < source.length; i += 1) {
    const char = source.charAt(i);
    if (quote !== null) {
      if (char === '\\' && depth > 0) i += 1;
      else if (char === quote) quote = null;
    } else if (char === '"' || char === "'" || (char === '`' && depth > 0)) quote = char;
    else if (depth > 0) {
      if (char === '{') depth += 1;
      else if (char === '}') depth -= 1;
    } else if (char === '{') depth = 1;
    else if (char === '>') return i;
  }
  return source.length;
};

/** Every `<ul>` and `<ol>` opening tag of a source file, even when its attributes run over several lines. */
export const listTags = (source: string): ListTag[] =>
  [...source.matchAll(/<(?:ul|ol)(?=[\s>])/g)].map((match) => {
    const start = match.index ?? 0;
    return {
      text: source.slice(start, endOfTag(source, start) + 1),
      line: source.slice(0, start).split('\n').length,
    };
  });
