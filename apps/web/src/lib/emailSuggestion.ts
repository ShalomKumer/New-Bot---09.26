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

/** Real domains that look like a typo of a provider (`mail.com` is not `gmail.com`): never "corrected". */
const OTHER_REAL_DOMAINS = [
  'mail.com',
  'gmx.com',
  'gmx.net',
  'me.com',
  'aol.com',
  'pm.me',
  'zoho.com',
  'yandex.com',
  'hotmail.co.uk',
  'yahoo.co.uk',
  'outlook.co.il',
  'live.co.il',
  'hotmail.co.il',
  'inbox.com',
  'fastmail.com',
  'tutanota.com',
  'hey.com',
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

/** How far a typo may be from a provider: one slip for the short names (`live.com`), two for the rest. */
const allowedDistance = (provider: string): number => (provider.length <= 8 ? 1 : 2);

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

  let best: { readonly provider: string; readonly distance: number } | undefined;
  for (const provider of PROVIDERS) {
    const distance = editDistance(domain, provider);
    if (distance > allowedDistance(provider)) continue;
    if (best === undefined || distance < best.distance) best = { provider, distance };
  }
  if (best !== undefined) return `${local}@${best.provider}`;

  // Any other domain with a slipped `.com`: `example.con` -> `example.com`.
  const dot = domain.lastIndexOf('.');
  const label = domain.slice(0, dot);
  if (label !== '' && COM_SLIPS.has(domain.slice(dot + 1))) return `${local}@${label}.com`;
  return undefined;
};
