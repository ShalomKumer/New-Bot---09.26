// The colour arithmetic the contrast tests share: the DNA's tokens (`dna/tokens.test.ts`), Or's (`dna/character/character.test.ts`) and Google's button (`dna/auth/GoogleButton.test.tsx`).

export type Rgb = readonly [number, number, number];
export type Theme = Readonly<Record<string, Rgb>>;

/** `#rrggbb` as three channels. */
export const hexToRgb = (hex: string): Rgb => {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) as unknown as Rgb;
};

/** Every `--color-*: #hex` declaration in the `{ ... }` block that follows `selector` in `css`. */
export const readTokens = (css: string, selector: RegExp): Theme => {
  const start = css.search(selector);
  if (start === -1) throw new Error(`no block matches ${String(selector)}`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const tokens: Record<string, Rgb> = {};
  for (const match of body.matchAll(/--color-([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) {
    tokens[match[1] as string] = hexToRgb(match[2] as string);
  }
  return tokens;
};

/** WCAG relative luminance. */
export const luminance = ([r, g, b]: Rgb): number => {
  const channel = (value: number) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

/** WCAG contrast ratio of two colours, the order does not matter. */
export const contrast = (a: Rgb, b: Rgb): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** `foreground` at `alpha` over `background` - what `bg-up/10` paints on a page. */
export const tint = (foreground: Rgb, background: Rgb, alpha: number): Rgb =>
  foreground.map((v, i) => v * alpha + (background[i] as number) * (1 - alpha)) as unknown as Rgb;
