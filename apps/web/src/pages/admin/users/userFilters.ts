import {
  legalStandingSchema,
  userStatusSchema,
  type LegalStanding,
  type UserStatus,
} from '@app/shared';
import type { ListAdminUsersQuery } from '../../../api/adminUsersClient.js';

/**
 * What the page is asked. The account's state and where it stands on the documents are kept in the address
 * of the page, so a view can be linked to (the consents report does), reloaded and walked back to. What was
 * TYPED in the search is not: it is somebody's address, and an address is read by every log along the way.
 * It lives in the history entry of the page (`location.state`), which stays in this browser.
 */
export interface Filters {
  readonly q: string;
  readonly status: UserStatus | '';
  readonly legal: LegalStanding | '';
}

export const Q_MAX = 254;

/** The filters of a place in the history. What is not a filter (or not a valid one) is dropped, never an error. */
export const filtersOf = (
  search: string,
  state: unknown,
  personId: string | undefined,
): Filters => {
  const params = new URLSearchParams(search);
  const status = userStatusSchema.safeParse(params.get('status'));
  const legal = legalStandingSchema.safeParse(params.get('legal'));
  // What was typed (an address of a customer) is kept with the history entry, so it is kept with who typed it:
  // another operator who signs in on the same device and goes Back does not get the last one's search (rule S9).
  const typed =
    typeof state === 'object' &&
    state !== null &&
    'q' in state &&
    typeof state.q === 'string' &&
    'by' in state &&
    state.by === personId
      ? state.q
      : '';
  return {
    q: typed.length <= Q_MAX ? typed : '',
    status: status.success ? status.data : '',
    legal: legal.success ? legal.data : '',
  };
};

/** The address carries the state and the documents; never the search. */
export const paramsOf = (filters: Filters): URLSearchParams => {
  const params = new URLSearchParams();
  if (filters.status !== '') params.set('status', filters.status);
  if (filters.legal !== '') params.set('legal', filters.legal);
  return params;
};

/**
 * The query for the API: the filters that are set, and the cursor of the next page when there is
 * one.
 */
export const queryOf = (filters: Filters, cursor?: string): ListAdminUsersQuery => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.status === '' ? {} : { status: filters.status }),
  ...(filters.legal === '' ? {} : { legal: filters.legal }),
  ...(cursor === undefined ? {} : { cursor }),
});
