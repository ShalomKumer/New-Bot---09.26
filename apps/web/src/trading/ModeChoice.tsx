import { useRef, useState } from 'react';
import { connectionModeSchema, type ConnectionMode } from '@app/shared';
import { RadioCards } from '../dna/ui/fields/RadioCards.js';
import { Button } from '../dna/ui/buttons/Button.js';
import {
  MODE_OPTIONS,
  MODE_STEP_ERROR,
  MODE_STEP_LEAD,
  MODE_STEP_LEGEND,
  MODE_STEP_NEXT,
  MODE_STEP_NO_MAIL,
} from '../lib/bots/modeWords.js';

export interface ModeChoiceProps {
  /** The mode chosen so far, or `null`: nothing is preselected. */
  readonly value: ConnectionMode | null;
  readonly onChoose: (mode: ConnectionMode) => void;
  /** On the way forward, once a mode is chosen. */
  readonly onNext: () => void;
  /** Back out of the step: to the choice of the exchange. */
  readonly onBack: () => void;
}

/**
 * The step "מצב המסחר" of the start path (docs/design/data-pages.md): two cards, each with what it does and what it costs, and nothing
 * chosen. "הבא" with no choice shows the error under the group and puts the focus on the first card, so a keyboard user lands where the
 * fix is. It sits before the guide so that the jump "I already have a key" never skips the decision.
 */
export const ModeChoice = ({ value, onChoose, onNext, onBack }: ModeChoiceProps) => {
  const first = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | undefined>(undefined);

  const next = () => {
    if (value === null) {
      setError(MODE_STEP_ERROR);
      first.current?.focus();
      return;
    }
    onNext();
  };

  return (
    <div className="flex max-w-lg flex-col gap-(--sp-stack)">
      <p className="text-muted">{MODE_STEP_LEAD}</p>
      <RadioCards
        legend={MODE_STEP_LEGEND}
        name="mode"
        value={value}
        firstRef={first}
        error={error}
        options={MODE_OPTIONS.map((option) => ({
          value: option.mode,
          title: option.title,
          children: (
            <>
              <span className="text-small">{option.does}</span>{' '}
              <span className="text-small text-muted">{option.costs}</span>
            </>
          ),
        }))}
        onChange={(picked) => {
          const mode = connectionModeSchema.safeParse(picked);
          if (!mode.success) return;
          setError(undefined);
          onChoose(mode.data);
        }}
      />
      <p className="text-small text-muted">{MODE_STEP_NO_MAIL}</p>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
        <Button variant="outline" onClick={onBack}>
          הקודם
        </Button>
        <Button onClick={next}>{MODE_STEP_NEXT}</Button>
      </div>
    </div>
  );
};
