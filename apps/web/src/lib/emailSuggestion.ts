/**
 * "Did you mean gmail.com?": a typed address whose domain is one keystroke or two away from a well-known
 * mail provider's. Only a suggestion - an address that is no provider's is usually right, and the person
 * decides. Pure, no network: nothing about the address leaves the browser.
 */

/** The providers a typo is matched against. */
const PROVIDERS = [
  'gmail.com',
  'hotmail.com',
  'outlook.com',
  'yahoo.com',
  'icloud.com',
  'walla.co.il',
  'walla.com',
  'live.com',
  'msn.com',
  'proton.me',
  'protonmail.com',
  'bezeqint.net',
  '012.net.il',
  'netvision.net.il',
  'yahoo.co.il',
];

/**
 * Real domains that look like a typo of a provider (`mail.com` is not `gmail.com`, `ymail.com` is Yahoo's): never
 * "corrected". The more of them, the fewer people are told that their right address is wrong.
 */
const OTHER_REAL_DOMAINS = [
  'mail.com',
  'email.com',
  'ymail.com',
  'rocketmail.com',
  'cloud.com',
  'gmx.com',
  'gmx.net',
  'gmx.de',
  'me.com',
  'mac.com',
  'aol.com',
  'pm.me',
  'zoho.com',
  'yandex.com',
  'yandex.ru',
  'mail.ru',
  'inbox.com',
  'fastmail.com',
  'tutanota.com',
  'hey.com',
  'hotmail.co.uk',
  'hotmail.co.il',
  'hotmail.fr',
  'hotmail.de',
  'hotmail.it',
  'hotmail.es',
  'yahoo.co.uk',
  'yahoo.co.in',
  'yahoo.co.jp',
  'yahoo.fr',
  'yahoo.de',
  'yahoo.it',
  'yahoo.es',
  'yahoo.ca',
  'outlook.co.il',
  'outlook.fr',
  'outlook.de',
  'live.co.il',
  'live.co.uk',
  'live.fr',
  'live.nl',
  'protonmail.ch',
];

const KNOWN = new Set([...PROVIDERS, ...OTHER_REAL_DOMAINS]);

/** A top level that is a slip of the finger for `com` and no country's. */
const COM_SLIPS = new Set(['con', 'cmo', 'vom', 'ocm', 'comm', 'xom']);

/** Damerau-Levenshtein distance (optimal string alignment): a swapped pair of letters costs one. */
export const editDistance = (a: string, b: string): number => {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = best;
    }
  }
  return d[a.length]![b.length]!;
};

/** The name of a domain and the rest (`walla.co.il` -> `walla`, `co.il`). */
const split = (domain: string): { readonly label: string; readonly suffix: string } => {
  const dot = domain.indexOf('.');
  return { label: domain.slice(0, dot), suffix: domain.slice(dot + 1) };
};

/**
 * How far the NAME of a typo may be from a provider's: nothing for the short ones (`live` and `line` are both
 * real), one slip for the middle sized, two for the long.
 */
const allowedLabelDistance = (label: string): number =>
  label.length <= 4 ? 0 : label.length <= 6 ? 1 : 2;

/**
 * The address the person probably meant, or `undefined` when there is nothing to suggest: no domain yet,
 * a domain that is a known one, or one too far from every provider. The part before the `@` is kept as typed.
 */
export const suggestEmail = (typed: string): string | undefined => {
  const email = typed.trim();
  const at = email.lastIndexOf('@');
  if (at < 1 || at !== email.indexOf('@')) return undefined;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase();
  if (domain === '' || !domain.includes('.')) return undefined;
  if (KNOWN.has(domain)) return undefined;

  // The name may be a slip away from a provider's, and the ending at most one slip away from its own (`.con`,
  // `.co`, `.co.l`) - never a different country's (`yahoo.co.jp` is not a typo of `yahoo.co.il`).
  const parts = split(domain);
  let best: { readonly provider: string; readonly distance: number } | undefined;
  for (const provider of PROVIDERS) {
    const known = split(provider);
    const label = editDistance(parts.label, known.label);
    const suffix = editDistance(parts.suffix, known.suffix);
    if (label > allowedLabelDistance(known.label) || suffix > 1) continue;
    const distance = label + suffix;
    if (best === undefined || distance < best.distance) best = { provider, distance };
  }
  if (best !== undefined) return `${local}@${best.provider}`;

  // Any other domain with a slipped `.com`: `example.con` -> `example.com`.
  const dot = domain.lastIndexOf('.');
  const label = domain.slice(0, dot);
  if (label !== '' && COM_SLIPS.has(domain.slice(dot + 1))) return `${local}@${label}.com`;
  return undefined;
};
