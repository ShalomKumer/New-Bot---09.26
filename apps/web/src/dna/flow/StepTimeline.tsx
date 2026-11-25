import { useId, useState } from 'react';
import { ArrowDownIcon, ArrowUpIcon, CheckIcon } from '../icons/icons.js';

/** More steps than this and the dots would not fit a line: the timeline becomes a bar that opens into the list (docs/design/trading.md, round 2). */
export const MAX_DOTS = 8;

/**
 * More steps than this and the dots do not fit a phone with a target of 44 px each (5 x 44 px fit the card, 6 do not): under 640 px the line
 * is the bar too. A wider screen keeps the dots up to `MAX_DOTS`.
 */
export const PHONE_DOTS = 5;

export interface StepTimelineProps {
  /** What the list of steps is called for a screen reader ("שלבי התחלת המסחר"). */
  readonly label: string;
  /** The name of each step, in order. */
  readonly steps: readonly string[];
  /** The step the person is on, from 0. */
  readonly current: number;
  /** A press on a dot (or a row of the list): every step is a jump, so "I already have a key" is a press on the last dot. */
  readonly onJump: (index: number) => void;
  /** A step that cannot be jumped to yet (the confirmation, before a key was checked): it is shown and said unavailable, never hidden. */
  readonly isLocked?: (index: number) => boolean;
  /** Why a locked step is locked, said in its name ("שלב 3 מתוך 5: ... (צריך לבחור קודם מצב מסחר)"); a locked step with none keeps its plain name. */
  readonly lockReason?: (index: number) => string | undefined;
}

const DOT =
  'grid size-8 shrink-0 place-items-center rounded-full border-2 text-label font-semibold press-motion';

/** The look of a step's dot: a check on what is done, the number on the rest, the ink fill on the one the person is on. */
const dotLook = (done: boolean, current: boolean): string =>
  current
    ? 'border-ink bg-ink text-surface'
    : done
      ? 'border-brand bg-brand text-on-brand'
      : 'border-line-strong bg-surface text-ink';

/** "שלב 2 מתוך 5 · בחירת בורסה": what the person is on, said in words. */
export const stepCaption = (current: number, steps: readonly string[]): string =>
  `שלב ${current + 1} מתוך ${steps.length} · ${steps[current] ?? ''}`;

/**
 * The line of dots above a flow (docs/design/trading.md, round 2, and rule 1 of "The rules these pages set"): a dot for each step, a
 * check on what is done, the name under the dot on a wide screen, and on a phone the dots stay with "שלב N מתוך M · name" under them.
 * The step the person is on is `aria-current="step"`. Every dot is a button of 44 x 44 px that jumps, named in full ("שלב 2 מתוך 5: בחירת
 * בורסה"), because the name under it is not on a phone. A flow of more than eight steps - on a phone, more than five - is a bar that opens
 * into the list. A step that cannot be used yet is `aria-disabled` and stays in the order, never `disabled`.
 */
export const StepTimeline = ({
  label,
  steps,
  current,
  onJump,
  isLocked,
  lockReason,
}: StepTimelineProps) => {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const total = steps.length;
  // The bar is the whole line when there are too many dots for any screen, and the phone's line when there are too many for a phone.
  const alwaysBar = total > MAX_DOTS;
  const phoneBar = total > PHONE_DOTS;
  const locked = (index: number): boolean => isLocked?.(index) === true;
  const press = (index: number) => {
    if (locked(index)) return;
    setOpen(false);
    onJump(index);
  };
  const nameOf = (index: number): string => {
    const reason = locked(index) ? lockReason?.(index) : undefined;
    const name = `שלב ${index + 1} מתוך ${total}: ${steps[index] ?? ''}`;
    return reason === undefined ? name : `${name} (${reason})`;
  };

  const stepButton = (index: number, withName: boolean) => {
    const here = index === current;
    return (
      <button
        type="button"
        aria-current={here ? 'step' : undefined}
        aria-disabled={locked(index) || undefined}
        aria-label={nameOf(index)}
        onClick={() => press(index)}
        className={`flex min-h-11 items-center gap-2.5 rounded-full text-start ${
          withName ? '' : 'min-w-11 justify-center'
        } ${locked(index) ? 'cursor-not-allowed text-muted' : 'cursor-pointer'}`}
      >
        <span aria-hidden="true" className={`${DOT} ${dotLook(index < current, here)}`}>
          {index < current ? <CheckIcon className="size-4" /> : index + 1}
        </span>
        {withName && (
          <span aria-hidden="true" className={`text-small ${here ? 'font-semibold' : ''}`}>
            {steps[index]}
          </span>
        )}
      </button>
    );
  };

  return (
    <nav aria-label={label} className="flex flex-col gap-2">
      {phoneBar && (
        <div className={`flex flex-col gap-2 ${alwaysBar ? '' : 'min-[640px]:hidden'}`}>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((value) => !value)}
            className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-field border-[1.5px] border-line-strong px-4 text-start text-label font-semibold"
          >
            <span>{stepCaption(current, steps)}</span>
            {open ? <ArrowUpIcon /> : <ArrowDownIcon />}
          </button>
          <ol id={listId} role="list" hidden={!open} className="flex flex-col gap-1">
            {steps.map((name, index) => (
              <li key={`${index}-${name}`}>{stepButton(index, true)}</li>
            ))}
          </ol>
        </div>
      )}

      {!alwaysBar && (
        <div className={`flex flex-col gap-2 ${phoneBar ? 'max-[639px]:hidden' : ''}`}>
          <ol role="list" className="flex items-start">
            {steps.map((name, index) => (
              <li
                key={`${index}-${name}`}
                className={`relative flex min-w-0 flex-col items-start ${index < total - 1 ? 'flex-1' : ''}`}
              >
                <div className="flex w-full items-center gap-1.5">
                  {stepButton(index, false)}
                  {index < total - 1 && (
                    <span
                      aria-hidden="true"
                      className={`h-0.5 flex-1 rounded-full ${index < current ? 'bg-brand' : 'bg-line-strong'}`}
                    />
                  )}
                </div>
                <span
                  aria-hidden="true"
                  className={`hidden min-[640px]:block min-[640px]:max-w-32 min-[640px]:pe-2 text-caption leading-tight ${
                    index === current ? 'font-semibold text-ink' : 'text-muted'
                  }`}
                >
                  {name}
                </span>
              </li>
            ))}
          </ol>
          {!phoneBar && (
            <p aria-hidden="true" className="text-small text-muted min-[640px]:hidden">
              {stepCaption(current, steps)}
            </p>
          )}
        </div>
      )}
    </nav>
  );
};
