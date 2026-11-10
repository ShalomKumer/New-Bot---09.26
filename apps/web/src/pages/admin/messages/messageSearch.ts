import type { ListAdminMessagesQuery } from '../../../api/adminMessagesClient.js';

export type State = 'open' | 'handled';

/** The state in the address: anything but `handled` (a value edited by hand included) is the open ones. */
export const stateOf = (search: string): State =>
  new URLSearchParams(search).get('state') === 'handled' ? 'handled' : 'open';

/** One look at the address: a new object for every navigation, so asking again with the same state looks again. */
export interface Search {
  readonly state: State;
}

/**
 * The query for the API: the state asked for, and the cursor of the next page when there is one.
 */
export const queryOf = (search: Search, cursor?: string): ListAdminMessagesQuery => ({
  state: search.state,
  ...(cursor === undefined ? {} : { cursor }),
});
