/** Whether a value that may be left out is there: neither `undefined` nor `null` (a stored field that was never written, or was cleared). */
export const isSet = <T>(value: T | null | undefined): value is T =>
  value !== null && value !== undefined;
