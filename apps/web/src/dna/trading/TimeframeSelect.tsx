import type { RefObject } from 'react';
import { Select } from '../ui/fields/Select.js';

export interface TimeframeOption {
  /** The value in TradingView's format ("4h"), which is what the strategy keeps. */
  readonly value: string;
  /** The same in words ("4 שעות"). */
  readonly words: string;
}

export interface TimeframeSelectProps {
  readonly label: string;
  readonly name?: string | undefined;
  /** What the select offers, in the order given (the list is kept longest first by the server). */
  readonly options: readonly TimeframeOption[];
  /** The choice; '' is none, which is the placeholder. */
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** The first, empty option: "בחרו טווח זמן". It stays selectable; sending with it is an error. */
  readonly placeholder: string;
  /**
   * A value the form holds that the list does not offer: it stays on offer so the choice is not lost, last, and `note` marks it
   * ("לא ברשימה"). Without a note it is only a value the list is not known for yet (while the list loads).
   */
  readonly held?: (TimeframeOption & { readonly note?: string | undefined }) | undefined;
  readonly error?: string | undefined;
  readonly hint?: string | undefined;
  /** Holds the choice while the form is being sent or the list saved (`aria-disabled`, never `disabled`). */
  readonly locked?: boolean | undefined;
  readonly 'aria-describedby'?: string | undefined;
  /** The select itself, so that the focus can go back to it after the list was saved. */
  readonly selectRef?: RefObject<HTMLSelectElement | null> | undefined;
}

/** The words of an option: the words and the value beside them, which TradingView is given ("4 שעות · 4h"). */
const optionText = ({ words, value }: TimeframeOption, note?: string): string =>
  `${words} · ${value}${note === undefined ? '' : ` · ${note}`}`;

/**
 * The time frame of a strategy as a select (docs/design/trading.md, round 4): each range in words with its value beside them. The
 * select is the DNA's own, so a held form says `aria-disabled` and keeps it shut. A native select draws its popup itself; only the
 * closed select is styled.
 */
export const TimeframeSelect = ({
  label,
  name,
  options,
  value,
  onChange,
  placeholder,
  held,
  error,
  hint,
  locked = false,
  'aria-describedby': describedBy,
  selectRef,
}: TimeframeSelectProps) => (
  <Select
    ref={selectRef}
    label={label}
    name={name}
    value={value}
    error={error}
    hint={hint}
    locked={locked}
    aria-describedby={describedBy}
    onChange={(event) => onChange(event.target.value)}
  >
    <option value="">{placeholder}</option>
    {options.map((option) => (
      <option key={option.value} value={option.value}>
        {optionText(option)}
      </option>
    ))}
    {held !== undefined && <option value={held.value}>{optionText(held, held.note)}</option>}
  </Select>
);
