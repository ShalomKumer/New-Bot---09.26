import { CheckIcon } from '../icons/icons.js';

export interface PasswordRuleProps {
  /** For the field's `aria-describedby`, so the rule is read with the field. */
  readonly id?: string;
  /** Whether what was typed meets the rule. */
  readonly met: boolean;
  /** The rule, in words that stay the same: "לפחות 10 תווים". */
  readonly children: string;
}

/**
 * A rule of a new password that ticks as it is met (docs/design/auth.md, page 4). Its words never change; when it is met a green tick
 * appears before them and a screen reader hears that it is met, so colour is never the only sign. The unmet one is an empty ring.
 */
export const PasswordRule = ({ id, met, children }: PasswordRuleProps) => (
  <p id={id} data-met={met} className="flex items-center gap-2 text-small text-muted">
    {met ? (
      <CheckIcon className="size-4 text-brand" />
    ) : (
      <span
        aria-hidden="true"
        className="size-4 shrink-0 rounded-full border-[1.5px] border-line-strong"
      />
    )}
    <span>{children}</span>
    {met && <span className="sr-only">- מתקיים</span>}
  </p>
);
