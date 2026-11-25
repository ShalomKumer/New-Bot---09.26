import { useId } from 'react';
import type { ReactNode, Ref } from 'react';
import { FieldError } from './FieldMessages.js';
import { useFieldAria } from './useFieldAria.js';

export interface RadioCardOption {
  readonly value: string;
  /** The name of the choice: the card's heading. */
  readonly title: string;
  /** What it does and what it costs: the rest of the card, read with the choice. */
  readonly children: ReactNode;
}

export interface RadioCardsProps {
  /** The question the group answers: the fieldset's legend. */
  readonly legend: string;
  readonly name: string;
  readonly options: readonly RadioCardOption[];
  /** The chosen value, or `null` while nothing is chosen: a decision about money is never preselected (rule 28 of docs/design/data-pages.md). */
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  /** What is wrong with the group: said under it and tied to every choice, where the focus lands (the first one). */
  readonly error?: string | undefined;
  /** The first choice, for the page to put the focus on when the group is refused. */
  readonly firstRef?: Ref<HTMLInputElement>;
  /** Holds the group while what depends on it is being sent: still focusable, said unavailable, and a press changes nothing. */
  readonly locked?: boolean;
}

/**
 * A choice between a few things that each need a few sentences (docs/design/data-pages.md, "The step 'trading mode'", rule 28): real
 * radio buttons in one group with a legend, each covering its whole card, so a press anywhere on the card chooses it and the keyboard
 * and the screen reader work as they always do. A choice is NAMED by its title and DESCRIBED by the rest of its card (what it does and what
 * it costs): a name is read every time the focus moves within the group, a description once the person asks or waits. The chosen card has a thick dark edge and a filled dot (never colour alone); a mistake is
 * said under the group, with an icon and words, and every choice points at it.
 */
export const RadioCards = ({
  legend,
  name,
  options,
  value,
  onChange,
  error,
  firstRef,
  locked = false,
}: RadioCardsProps) => {
  const aria = useFieldAria({ error, hint: undefined, describedBy: undefined });
  const base = useId();

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
      <legend className="mb-1 text-label font-medium">{legend}</legend>
      {options.map((option, index) => {
        const titleId = `${base}-title-${String(index)}`;
        const detailsId = `${base}-details-${String(index)}`;
        return (
          <label
            key={option.value}
            className={`relative flex items-start gap-3.5 rounded-card border bg-surface p-4 has-[:checked]:border-2 has-[:checked]:border-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${
              aria.hasError ? 'border-2 border-down' : 'border-[1.5px] border-line-strong'
            } ${locked ? 'cursor-not-allowed' : 'cursor-pointer hover:border-muted'}`}
          >
            <input
              ref={index === 0 ? firstRef : undefined}
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              aria-invalid={aria.hasError || undefined}
              aria-disabled={locked || undefined}
              aria-labelledby={titleId}
              aria-describedby={aria.hasError ? `${aria.errorId} ${detailsId}` : detailsId}
              onChange={() => {
                // The group is controlled by whoever uses it: a change that is not passed on is undone by React.
                if (!locked) onChange(option.value);
              }}
              className="peer absolute inset-0 m-0 size-full cursor-[inherit] opacity-0"
            />
            <span
              aria-hidden="true"
              className="mt-0.5 size-6 shrink-0 rounded-full border-[1.5px] border-line-strong bg-surface peer-checked:border-ink peer-checked:bg-ink peer-checked:shadow-[inset_0_0_0_4px_var(--color-surface)]"
            />
            <span className="flex min-w-0 flex-col gap-1.5">
              <span id={titleId} className="text-field font-semibold">
                {option.title}
              </span>
              <span id={detailsId} className="flex flex-col gap-1.5">
                {option.children}
              </span>
            </span>
          </label>
        );
      })}
      {aria.hasError && <FieldError id={aria.errorId}>{error}</FieldError>}
    </fieldset>
  );
};
