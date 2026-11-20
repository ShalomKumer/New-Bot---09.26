import { useState } from 'react';

/**
 * Which record of a list the panel beside it shows (docs/design.md, rule 18). Nobody has chosen when the page opens, so the first one
 * is shown; and a record that is no longer in the list (a new search, Back, a message that left) is never shown, so the panel is
 * never empty while the list is not. The id is kept apart from the list, so a person the new list still holds stays chosen.
 */
export const useListSelection = (ids: readonly string[]) => {
  const [chosen, setChosen] = useState<string | null>(null);
  const selectedId = chosen !== null && ids.includes(chosen) ? chosen : (ids[0] ?? null);

  return { selectedId, select: setChosen };
};
