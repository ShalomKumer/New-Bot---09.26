import type { WizardStep } from './GuideWizard.js';

/** `?step=3` is a guide screen and `?step=connect` the last one; anything else is no step. */
export const parseWizardStep = (raw: string | null): WizardStep | null => {
  if (raw === 'connect') return 'connect';
  if (raw !== null && /^[1-9][0-9]{0,2}$/.test(raw)) return Number(raw);
  return null;
};
