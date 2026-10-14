/**
 * A share as a whole percent, rounded DOWN: "100%" must mean everyone, never "99.6% of everyone", and
 * "<1%" (never "0%") for someone who is there. A dash when there is nobody to take a share of.
 */
export const share = (part: number, total: number): string => {
  if (total <= 0) return '—';
  const percent = Math.floor((part * 100) / total);
  return part > 0 && percent === 0 ? '<1%' : `${String(percent)}%`;
};

/** "חשבון אחד" for one - "1 חשבונות" is not Hebrew. */
export const accountsCount = (count: number): string =>
  count === 1 ? 'חשבון אחד' : `${String(count)} חשבונות`;
