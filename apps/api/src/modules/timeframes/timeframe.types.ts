import type { SaveTimeframesInput } from '@app/shared';
import type { RequestMeta } from '../auth/auth.types.js';

/** What the operator's client sees: the list, longest first, and whether it is the default one that nobody has saved yet. */
export interface TimeframeListView {
  readonly timeframes: readonly string[];
  /** When it was last saved, or `null` for the defaults. */
  readonly updatedAt: string | null;
  readonly isDefault: boolean;
}

/** The list of time frames behind the select of the create page and of a strategy's details. */
export interface TimeframeService {
  /** The saved list, or the default one while nobody has saved a list. */
  get(): Promise<TimeframeListView>;
  /** Replaces the whole list (the last save wins) and records who did it, with the list before and after. */
  save(input: SaveTimeframesInput, adminId: string, meta: RequestMeta): Promise<TimeframeListView>;
}
