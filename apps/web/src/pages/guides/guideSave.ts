import type { GuideStep } from '@app/shared';

/**
 * The steps to send when one step is saved: the saved steps, with `step` in the place of the one that has its id (found by id, never by
 * place, so another person's move since the step was opened cannot send this edit to another step), or after the last one when no saved
 * step has it (a new step). Every other step is the very object that was saved: a step save writes that step and nothing else.
 */
export const withStep = (saved: readonly GuideStep[], step: GuideStep): GuideStep[] =>
  saved.some((existing) => existing.id === step.id)
    ? saved.map((existing) => (existing.id === step.id ? step : existing))
    : [...saved, step];
