/**
 * A guide step by its 1-based number, the screen that follows the guide (entering the key), or - on the path that starts a bot - the step
 * that comes before the guide: the mode.
 */
export type WizardStep = number | 'connect' | 'mode';

/** `?step=3` is a guide screen and `?step=connect` the last one; anything else is no step. The URL's meaning is the flow's state, whatever the timeline shows. */
export const parseWizardStep = (raw: string | null, withMode = false): WizardStep | null => {
  if (raw === 'connect') return 'connect';
  // The mode is a step of the path that starts a bot only: the path that moves a bot has no such screen, so the word is no step there.
  if (raw === 'mode' && withMode) return 'mode';
  if (raw !== null && /^[1-9][0-9]{0,2}$/.test(raw)) return Number(raw);
  return null;
};
