import type { ComponentProps } from 'react';

export interface SwitchProps extends Omit<
  ComponentProps<'button'>,
  'onClick' | 'role' | 'children' | 'type'
> {
  readonly checked: boolean;
  readonly onCheckedChange: (next: boolean) => void;
  /**
   * Shown as unavailable but still focusable (`aria-disabled`, not `disabled`), so a keyboard or
   * screen-reader user can land on it and read the reason given by `aria-describedby`.
   */
  readonly blocked?: boolean;
  /** An update is in flight: further presses are ignored until it settles. */
  readonly busy?: boolean;
}

/**
 * An on/off control for a setting that applies at once ("פעיל" / "לא פעיל"). Give it an accessible
 * name that says WHAT it controls (`aria-labelledby`), never its state - `aria-checked` carries that.
 *
 * The thumb sits at the inline end when on, so it mirrors in RTL. Every colour pair here (border,
 * thumb and track against the page) is pinned above the 3:1 non-text minimum by `contrast.test.ts`.
 */
export const Switch = ({
  checked,
  onCheckedChange,
  blocked = false,
  busy = false,
  className = '',
  ...rest
}: SwitchProps) => {
  const inert = blocked || busy;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-disabled={blocked || undefined}
      aria-busy={busy || undefined}
      onClick={() => {
        if (!inert) onCheckedChange(!checked);
      }}
      className={`inline-flex h-9 items-center rounded-full px-1 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent ${
        inert ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
      } ${className}`}
      {...rest}
    >
      <span
        aria-hidden="true"
        className={`flex h-6 w-11 items-center rounded-full border px-0.5 ${
          checked
            ? 'justify-end border-accent bg-accent'
            : 'justify-start border-ink-muted bg-surface-secondary'
        }`}
      >
        <span className={`size-4.5 rounded-full ${checked ? 'bg-surface' : 'bg-ink-muted'}`} />
      </span>
    </button>
  );
};
