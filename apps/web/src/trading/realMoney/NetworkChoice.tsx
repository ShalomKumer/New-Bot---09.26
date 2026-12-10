import type { Ref } from 'react';
import { exchangeNetworkSchema, type ExchangeNetwork } from '@app/shared';
import { RadioCards } from '../../dna/ui/fields/RadioCards.js';
import {
  NETWORK_OPTIONS,
  NETWORK_STEP_ERROR,
  NETWORK_STEP_LEAD,
  NETWORK_STEP_LEGEND,
} from './realMoneyWords.js';

export interface NetworkChoiceProps {
  /** The money chosen so far, or `null`: nothing is preselected. */
  readonly value: ExchangeNetwork | null;
  readonly onChoose: (network: ExchangeNetwork) => void;
  /** Said under the group when the person went on without choosing. */
  readonly showError: boolean;
  /** The first card, for the step to put the focus on when the group is refused. */
  readonly firstRef: Ref<HTMLInputElement>;
}

/**
 * The question "in which money" - play money or real money - as two cards with what each does and what it costs, and nothing chosen
 * (docs/design/data-pages.md, rule 28). It sits on the screen of the mode and only where the real market is open for the exchange: where
 * it is not, there is nothing to ask, and the bot is on play money as it always was.
 */
export const NetworkChoice = ({ value, onChoose, showError, firstRef }: NetworkChoiceProps) => (
  <div className="flex flex-col gap-(--sp-stack)">
    <p className="text-muted">{NETWORK_STEP_LEAD}</p>
    <RadioCards
      legend={NETWORK_STEP_LEGEND}
      name="network"
      value={value}
      firstRef={firstRef}
      error={showError ? NETWORK_STEP_ERROR : undefined}
      options={NETWORK_OPTIONS.map((option) => ({
        value: option.network,
        title: option.title,
        children: (
          <>
            <span className="text-small">{option.does}</span>{' '}
            <span className="text-small text-muted">{option.costs}</span>
          </>
        ),
      }))}
      onChange={(picked) => {
        const network = exchangeNetworkSchema.safeParse(picked);
        if (network.success) onChoose(network.data);
      }}
    />
  </div>
);
