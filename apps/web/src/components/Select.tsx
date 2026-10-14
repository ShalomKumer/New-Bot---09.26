import { useId } from 'react';
import type { ComponentProps } from 'react';

export interface SelectProps extends Omit<ComponentProps<'select'>, 'id' | 'className'> {
  readonly label: string;
}

/** A labelled native `<select>`, in the same shape as `Input`. Pass the `<option>`s as children. */
export const Select = ({ label, children, ...rest }: SelectProps) => {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        className="h-11 w-full rounded-xl border border-line-strong bg-surface px-4 text-base text-ink transition-colors focus:outline-2 focus:outline-offset-0 focus:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
        {...rest}
      >
        {children}
      </select>
    </div>
  );
};
