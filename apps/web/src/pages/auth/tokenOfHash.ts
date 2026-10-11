/**
 * The token of an emailed link that carries it in the fragment (`#token=...`), which no server - ours, a CDN, a
 * proxy - ever sees. `null` when there is none, or when it is empty (a link cut short): either way there is no link.
 */
export const tokenOfHash = (hash: string): string | null => {
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('token');
  return token === null || token === '' ? null : token;
};
