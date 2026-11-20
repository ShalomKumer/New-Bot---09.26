import { Checkbox, type CheckboxProps } from '../ui/fields/Checkbox.js';
import { LegalLink } from './LegalLink.js';

/**
 * The box on the screen that starts a bot (docs/design/trading.md, round 2): the risk of losing the money is read and understood, for THIS
 * bot. One sentence with the link to the disclosure (another tab, so the form keeps what was typed). Where it sits there is no character
 * (a page of money and risk, rule 2).
 */
export const RiskCheckbox = (props: Omit<CheckboxProps, 'label' | 'type'>) => (
  <Checkbox
    {...props}
    label={
      <>
        קראתי את <LegalLink document="risk">גילוי הסיכונים</LegalLink> ואני מבין/ה שאני עלול/ה
        להפסיד את כל הכסף שבחשבון המסחר.
      </>
    }
  />
);
