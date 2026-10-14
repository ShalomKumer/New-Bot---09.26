const FORMAT = new Intl.DateTimeFormat('he-IL', { dateStyle: 'medium', timeStyle: 'short' });
const DAY = new Intl.DateTimeFormat('he-IL', { dateStyle: 'medium' });

/** "12 באוק׳ 2026, 18:05" - the moment, in the viewer's time zone. Nothing for a value that is not a date. */
export const formatDateTime = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : FORMAT.format(date);
};

/** The day only. */
export const formatDay = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : DAY.format(date);
};
