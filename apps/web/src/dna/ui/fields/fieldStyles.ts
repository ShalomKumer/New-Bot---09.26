// The looks the fields share (docs/design.md: spacing B, radius A, rules 16 and 24, and docs/design/auth.md).

/** The label above a field. */
export const labelClassName = 'text-label font-medium';

/** A field and its label, hint and error: 6 px from the label to the field. */
export const fieldClassName = 'flex flex-col gap-(--sp-label)';

// 1.5 px border in `line-strong` (3:1 against the page and a card); the hover darkens it. With an error the edge is thick (2 px)
// and red, and it does not change on hover. A field that is held while its form is sent is `readOnly`, never `disabled`: it
// keeps the focus the person is typing in. The text of a field is 16 px so a phone does not zoom in on it.
const base =
  'w-full rounded-field bg-surface text-field text-ink transition-colors duration-(--dur-fast) placeholder:text-muted focus-visible:outline-offset-2 read-only:cursor-not-allowed read-only:bg-surface-2';

/** The classes of the box of a text field, a text area or a select. */
export const controlClassName = (hasError: boolean, className = ''): string =>
  `${base} ${hasError ? 'border-2 border-down' : 'border-[1.5px] border-line-strong hover:border-muted'} ${className}`.trim();
