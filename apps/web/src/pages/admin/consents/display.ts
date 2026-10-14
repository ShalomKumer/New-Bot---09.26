/**
 * A share as a whole percent, rounded DOWN: "100%" must mean everyone, never "99.6% of everyone".
 * A dash when there is nobody to take a share of.
 */
export const share = (part: number, total: number): string =>
  total <= 0 ? '—' : `${String(Math.floor((part * 100) / total))}%`;
