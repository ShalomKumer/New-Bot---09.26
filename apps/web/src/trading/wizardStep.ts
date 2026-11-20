/** A guide step by its 1-based number, or the screen that follows the guide: entering the key. */
export type WizardStep = number | 'connect';

/** `?step=3` is a guide screen and `?step=connect` the last one; anything else is no step. The URL's meaning is the flow's state, whatever the timeline shows. */
export const parseWizardStep = (raw: string | null): WizardStep | null => {
  if (raw === 'connect') return 'connect';
  if (raw !== null && /^[1-9][0-9]{0,2}$/.test(raw)) return Number(raw);
  return null;
};
