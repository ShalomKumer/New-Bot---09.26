import { useAmounts } from '../../../contexts/amounts/AmountsContext.js';
import { HIDE_AMOUNTS_LABEL } from '../../../lib/money/amountWords.js';
import { EyeIcon, EyeOffIcon } from '../../icons/icons.js';
import { iconButton } from './headerStyles.js';

/**
 * The eye of the bar (2026-12-10): hides the amounts of the person's own money behind dots and shows them again; percentages and counts stay.
 * One label that never changes, and the state in `aria-pressed` - pressed means the amounts are hidden. The icon is the eye shut while they
 * are hidden. For a person signed in with a verified address, the only one who has any money on a page.
 */
export const HideAmountsButton = () => {
  const { hidden, toggle } = useAmounts();

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={HIDE_AMOUNTS_LABEL}
      aria-pressed={hidden}
      title={HIDE_AMOUNTS_LABEL}
      className={iconButton}
    >
      {hidden ? <EyeOffIcon /> : <EyeIcon />}
    </button>
  );
};
