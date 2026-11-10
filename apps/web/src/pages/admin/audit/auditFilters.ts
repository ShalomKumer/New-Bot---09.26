import {
  auditActionSchema,
  auditOutcomeSchema,
  type AuditAction,
  type AuditOutcome,
} from '@app/shared';
import type { ListAdminAuditQuery } from '../../../api/adminAuditClient.js';
import { isDayField, startOfDayIso } from '../../../lib/dateTime.js';

const OBJECT_ID = /^[0-9a-f]{24}$/;

/**
 * What the page is asked: the filters, all kept in the address of the page (an action, an outcome, two days
 * and the id of a person - never an address someone typed), so a view can be sent on, reloaded, and walked
 * back to. An empty string is "no filter".
 */
export interface Filters {
  readonly action: AuditAction | '';
  readonly outcome: AuditOutcome | '';
  /** A day, as a date field holds it (`2026-10-14`). */
  readonly from: string;
  readonly to: string;
  /** The account the entries were made under. */
  readonly actor: string;
  /** The account the entries were about: who looked at it. */
  readonly target: string;
}

export const NO_FILTERS: Filters = {
  action: '',
  outcome: '',
  from: '',
  to: '',
  actor: '',
  target: '',
};

/** The filters of an address. What is not a filter (or not a valid one) is dropped, never an error. */
export const filtersOf = (params: URLSearchParams): Filters => {
  const action = auditActionSchema.safeParse(params.get('action'));
  const outcome = auditOutcomeSchema.safeParse(params.get('outcome'));
  const day = (name: string): string => {
    const value = params.get(name) ?? '';
    return isDayField(value) ? value : '';
  };
  const id = (name: string): string => {
    const value = params.get(name) ?? '';
    return OBJECT_ID.test(value) ? value : '';
  };
  const from = day('from');
  const to = day('to');
  return {
    action: action.success ? action.data : '',
    outcome: outcome.success ? outcome.data : '',
    from,
    // A range that ends before it starts (the address was edited by hand) is dropped like any wrong value.
    to: from !== '' && to !== '' && from > to ? '' : to,
    actor: id('actor'),
    target: id('target'),
  };
};

/** The address of a set of filters: only the ones that are set. */
export const paramsOf = (filters: Filters): URLSearchParams => {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value !== '') params.set(name, value);
  }
  return params;
};

/** Whether any filter is set. */
export const hasFilters = (filters: Filters): boolean =>
  Object.values(filters).some((value) => value !== '');

/** The query for the API: days become moments in the viewer's own zone, and the last day is included whole. */
export const queryOf = (filters: Filters, cursor?: string): ListAdminAuditQuery => {
  const from = startOfDayIso(filters.from);
  const to = startOfDayIso(filters.to, 1);
  return {
    ...(filters.action === '' ? {} : { action: filters.action }),
    ...(filters.outcome === '' ? {} : { outcome: filters.outcome }),
    ...(filters.actor === '' ? {} : { actor: filters.actor }),
    ...(filters.target === '' ? {} : { target: filters.target }),
    ...(from === null ? {} : { from }),
    ...(to === null ? {} : { to }),
    ...(cursor === undefined ? {} : { cursor }),
  };
};
