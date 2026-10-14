/**
 * The words for `key` in a table - only if the table itself has it (not `constructor`, not `toString`, which
 * every object inherits) - or the key as it came: a value this page has no words for (a newer API than the
 * page) is shown, never hidden.
 */
export const labelOr = (labels: Readonly<Record<string, string>>, key: string): string =>
  (Object.hasOwn(labels, key) ? labels[key] : undefined) ?? key;
