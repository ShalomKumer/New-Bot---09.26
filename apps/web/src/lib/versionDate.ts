/**
 * The date of a text's version in words ("10 באוקטובר 2026"). A version is a calendar date (`2026-10-10`), so no time zone may shift
 * it: it is read and written as UTC.
 */
export const versionDateLabel = (version: string): string =>
  new Date(`${version}T00:00:00Z`).toLocaleDateString('he-IL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
