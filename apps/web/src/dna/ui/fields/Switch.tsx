import type { ComponentProps } from 'react';

export interface SwitchProps extends Omit<
  ComponentProps<'button'>,
  'onClick' | 'role' | 'children' | 'type'
> {
  readonly checked: boolean;
  readonly onCheckedChange: (next: boolean) => void;
  /**
   * Shown as unavailable but still focusable (`aria-disabled`, not `disabled`), so a keyboard or screen-reader user can land on
   * it and read the reason given by `aria-describedby`.
   */
  readonly blocked?: boolean;
  /** An update is in flight: further presses are ignored until it settles. */
  readonly busy?: boolean;
}

/**
 * An on/off control for a setting that applies at once ("פעיל" / "לא פעיל"). Give it an accessible name that says WHAT it controls
 * (`aria-labelledby`), never its state - `aria-checked` carries that. The target is 44 px high.
 *
 * The thumb sits at the inline end when on, so it mirrors in RTL. Off, the edge is `line-strong` (3:1 against a card and the page);
 * on, the track is the brand green with a thumb of its own label colour.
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
      className={`inline-flex h-11 items-center rounded-full px-1 ${
        inert ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
      } ${className}`.trim()}
      {...rest}
    >
      <span
        aria-hidden="true"
        className={`flex h-6 w-11 items-center rounded-full border-[1.5px] px-0.5 transition-colors duration-(--dur-fast) ${
          checked
            ? 'justify-end border-brand bg-brand'
            : 'justify-start border-line-strong bg-surface-2'
        }`}
      >
        {/* The thumb is a fill and nothing else; in Windows' forced-colours mode every fill is replaced and it would vanish, leaving a
            switch whose state cannot be seen. A transparent border is drawn in a system colour there and invisible everywhere else. */}
        <span
          className={`size-4 rounded-full border-2 border-transparent ${checked ? 'bg-on-brand' : 'bg-muted'}`}
        />
      </span>
    </button>
  );
};
