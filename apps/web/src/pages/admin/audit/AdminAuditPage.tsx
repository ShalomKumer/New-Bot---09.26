import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import {
  auditActionSchema,
  auditOutcomeSchema,
  type AuditAction,
  type AuditOutcome,
} from '@app/shared';
import type { AdminAuditEntry, ListAdminAuditQuery } from '../../../api/adminAuditClient.js';
import { describeError } from '../../../api/messages.js';
import { Alert } from '../../../components/ui/Alert.js';
import { Badge } from '../../../components/ui/Badge.js';
import { Button } from '../../../components/ui/Button.js';
import { Input } from '../../../components/ui/Input.js';
import { Layout } from '../../../components/layout/Layout.js';
import { LoadingState } from '../../../components/ui/LoadingState.js';
import { Moment } from '../../../components/ui/Moment.js';
import { Select } from '../../../components/ui/Select.js';
import { TextButton } from '../../../components/ui/TextButton.js';
import { useAdminAuditClient } from '../../../contexts/AdminAuditClientContext.js';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { useFocusFirstInvalid } from '../../../hooks/useFocusFirstInvalid.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';
import { isDayField, startOfDayIso } from '../../../lib/dateTime.js';
import {
  ACTION_GROUPS,
  actionLabel,
  AUDIT_ACTION_LABELS,
  OUTCOME_LABELS,
  targetLabel,
} from './display.js';

const OBJECT_ID = /^[0-9a-f]{24}$/;

/**
 * What the page is asked: the filters, all kept in the address of the page (an action, an outcome, two days
 * and the id of a person - never an address someone typed), so a view can be sent on, reloaded, and walked
 * back to. An empty string is "no filter".
 */
interface Filters {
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

const NO_FILTERS: Filters = { action: '', outcome: '', from: '', to: '', actor: '', target: '' };

/** The filters of an address. What is not a filter (or not a valid one) is dropped, never an error. */
const filtersOf = (params: URLSearchParams): Filters => {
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

const paramsOf = (filters: Filters): URLSearchParams => {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value !== '') params.set(name, value);
  }
  return params;
};

const hasFilters = (filters: Filters): boolean =>
  Object.values(filters).some((value) => value !== '');

/** The query for the API: days become moments in the viewer's own zone, and the last day is included whole. */
const queryOf = (filters: Filters, cursor?: string): ListAdminAuditQuery => {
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

/** One look at the address: a new object for every navigation, so asking again with the same filters looks again. */
interface Search {
  readonly filters: Filters;
}

/** What a "load more" is doing and for which search; on any other search it has nothing to show. */
interface More {
  readonly search: Search;
  readonly busy: boolean;
  readonly error: string | null;
}

interface Loaded {
  /** The search these entries answer; an answer for an older search is never shown. */
  readonly search: Search;
  readonly entries: readonly AdminAuditEntry[];
  readonly nextCursor: string | null;
  readonly error: string | null;
}

const LINK =
  'rounded-full text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent';

const RANGE_ERROR = 'תאריך הסיום קודם לתאריך ההתחלה';

const Entry = ({ entry }: { readonly entry: AdminAuditEntry }) => (
  <li
    id={`entry-${entry.id}`}
    // Not in the tab order, but it can take the focus: after "load more" the first new entry gets it.
    tabIndex={-1}
    className="flex flex-col gap-1.5 rounded-xl border border-line p-4 outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
  >
    <p className="flex flex-wrap items-center gap-2">
      <span className="font-medium">{actionLabel(entry.action)}</span>
      {entry.outcome === 'failure' && <Badge tone="bad">נכשל</Badge>}
    </p>
    <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-muted">
      {/* The code as written, unless the words ARE the code (an action this page has no words for). */}
      {actionLabel(entry.action) !== entry.action && <bdi dir="ltr">{entry.action}</bdi>}
      {entry.reason !== null && <bdi dir="ltr">{entry.reason}</bdi>}
    </p>
    <p className="text-sm">
      {entry.actor === null ? (
        <span className="text-ink-muted">אירוע בלי חשבון</span>
      ) : entry.actor.email === null ? (
        <>
          <span className="text-ink-muted">חשבון שנמחק </span>
          <bdi dir="ltr">{entry.actor.id}</bdi>
        </>
      ) : (
        <Link to={`/admin/users/${entry.actor.id}`} dir="ltr" className={`${LINK} break-all`}>
          {entry.actor.email}
        </Link>
      )}
    </p>
    {entry.target !== null && (
      <p className="text-sm text-ink-muted">
        על {targetLabel(entry.target.type)}{' '}
        {entry.target.type === 'user' ? (
          <Link to={`/admin/users/${entry.target.id}`} dir="ltr" className={`${LINK} break-all`}>
            {entry.target.id}
          </Link>
        ) : (
          <bdi dir="ltr">{entry.target.id}</bdi>
        )}
      </p>
    )}
    {/* Separate items, not one line of text: a Hebrew date, an address and a browser each keep their own
        direction and wrap between them, never inside one. */}
    <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-muted">
      <Moment iso={entry.at} />
      {entry.ip !== null && <bdi dir="ltr">{entry.ip}</bdi>}
      {(entry.browser !== null || entry.os !== null) && (
        <bdi dir="ltr">{[entry.browser, entry.os].filter((part) => part !== null).join(' · ')}</bdi>
      )}
    </p>
  </li>
);

/** A filter that came from a person's page and has no field of its own: shown, and removable. */
const PersonFilter = ({
  prefix,
  id,
  onRemove,
}: {
  readonly prefix: string;
  readonly id: string;
  readonly onRemove: () => void;
}) => (
  <li className="flex flex-wrap items-center gap-x-2 rounded-xl border border-line px-4 py-1">
    <span className="text-sm">
      {prefix}{' '}
      <Link to={`/admin/users/${id}`} dir="ltr" className={`${LINK} break-all`}>
        {id}
      </Link>
    </span>
    <TextButton onClick={onRemove}>הסרת הסינון</TextButton>
  </li>
);

export const AdminAuditPage = () => {
  const client = useAdminAuditClient();
  const announce = useAnnounce();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  const search = useMemo<Search>(
    () => ({ filters: filtersOf(new URLSearchParams(location.search)) }),
    // A new object for every navigation (the key), even to the same address: asking again looks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [location.key, location.search],
  );

  // The fields hold a draft until "סינון" is pressed. They follow the address when it moves under them
  // (back, forward, a link from a person's page) - set while rendering, not in an effect, so the form
  // is never one frame behind and no remount takes the focus from the button just pressed.
  const [draft, setDraft] = useState<Filters>(search.filters);
  const [draftOf, setDraftOf] = useState<Search>(search);
  const [rangeError, setRangeError] = useState<string | null>(null);
  if (draftOf !== search) {
    setDraftOf(search);
    setDraft(search.filters);
    setRangeError(null);
  }

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [more, setMore] = useState<More | null>(null);
  // The first entry of a page just added: the focus goes there, so the button that was pressed (which
  // disappears on the last page) does not leave a keyboard user at the top of the page.
  const focusAfterLoad = useRef<string | null>(null);
  // The search on screen NOW (once it has been drawn), for an answer that arrives later to compare itself
  // with: a "load more" whose search is no longer the one on screen - a new search, the filters changed,
  // Back or Forward - is stale, and a stale answer changes nothing: not the list, not the busy button,
  // not what is said to a screen reader, not where the focus goes.
  const latestSearch = useRef(search);
  useEffect(() => {
    latestSearch.current = search;
  });

  useEffect(() => {
    let cancelled = false;
    client
      .listAudit(queryOf(search.filters))
      .then((page) => {
        if (cancelled) return;
        setLoaded({ search, entries: page.entries, nextCursor: page.nextCursor, error: null });
        announce(
          page.entries.length === 0
            ? 'לא נמצאו אירועים'
            : `נמצאו ${String(page.entries.length)} אירועים${page.nextCursor === null ? '' : ', ויש עוד'}`,
        );
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoaded({ search, entries: [], nextCursor: null, error: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [client, search, announce, redirectOnUnverified]);

  useEffect(() => {
    const id = focusAfterLoad.current;
    if (id === null) return;
    focusAfterLoad.current = null;
    document.getElementById(`entry-${id}`)?.focus();
  });

  // An answer for a search that is no longer the one on screen is not shown (the spinner is).
  const current = loaded !== null && loaded.search === search ? loaded : null;
  // The same for a "load more": it belongs to the search it was pressed on, so on any other it is neither
  // busy nor failed.
  const moreNow = more !== null && more.search === search ? more : null;
  const loadingMore = moreNow?.busy === true;
  const moreError = moreNow?.error ?? null;

  const goTo = (filters: Filters) => setSearchParams(paramsOf(filters));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft.from !== '' && draft.to !== '' && draft.from > draft.to) {
      setRangeError(RANGE_ERROR);
      focusFirstInvalid();
      return;
    }
    setRangeError(null);
    goTo(draft);
  };

  const loadMore = async () => {
    if (current === null || current.nextCursor === null || loadingMore) return;
    const asked = current.search;
    setMore({ search: asked, busy: true, error: null });
    try {
      const page = await client.listAudit(queryOf(asked.filters, current.nextCursor));
      if (latestSearch.current !== asked) return;
      setLoaded((now) =>
        now !== null && now.search === asked
          ? { ...now, entries: [...now.entries, ...page.entries], nextCursor: page.nextCursor }
          : now,
      );
      setMore({ search: asked, busy: false, error: null });
      focusAfterLoad.current = page.entries[0]?.id ?? null;
      announce(`נטענו עוד ${String(page.entries.length)} אירועים`);
    } catch (error: unknown) {
      if (latestSearch.current !== asked) return;
      setMore({
        search: asked,
        busy: false,
        error: redirectOnUnverified(error) ? null : describeError(error),
      });
    }
  };

  const applied = search.filters;
  return (
    <Layout title="יומן אבטחה" maxWidth="lg">
      <form
        ref={formRef}
        role="search"
        aria-label="סינון יומן האבטחה"
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="פעולה"
            value={draft.action}
            onChange={(event) => {
              const parsed = auditActionSchema.safeParse(event.target.value);
              setDraft({ ...draft, action: parsed.success ? parsed.data : '' });
            }}
          >
            <option value="">כל הפעולות</option>
            {ACTION_GROUPS.map((group) => (
              <optgroup key={group.area} label={group.label}>
                {group.actions.map((action) => (
                  <option key={action} value={action}>
                    {AUDIT_ACTION_LABELS[action]}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
          <Select
            label="תוצאה"
            value={draft.outcome}
            onChange={(event) => {
              const parsed = auditOutcomeSchema.safeParse(event.target.value);
              setDraft({ ...draft, outcome: parsed.success ? parsed.data : '' });
            }}
          >
            <option value="">הכול</option>
            <option value="failure">{OUTCOME_LABELS.failure}</option>
            <option value="success">{OUTCOME_LABELS.success}</option>
          </Select>
        </div>
        <fieldset className="m-0 grid min-w-0 gap-4 border-0 p-0 sm:grid-cols-2">
          <legend className="mb-1.5 p-0 text-sm font-medium">טווח תאריכים</legend>
          <Input
            label="מתאריך"
            type="date"
            max="9999-12-31"
            value={draft.from}
            onChange={(event) => setDraft({ ...draft, from: event.target.value })}
          />
          <Input
            label="עד תאריך (כולל)"
            type="date"
            max="9999-12-31"
            value={draft.to}
            error={rangeError ?? undefined}
            onChange={(event) => {
              setRangeError(null);
              setDraft({ ...draft, to: event.target.value });
            }}
          />
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">סינון</Button>
          {(hasFilters(applied) || hasFilters(draft)) && (
            <TextButton onClick={() => goTo(NO_FILTERS)}>ניקוי כל הסינונים</TextButton>
          )}
        </div>
      </form>

      {(applied.actor !== '' || applied.target !== '') && (
        <ul role="list" className="flex flex-col gap-2">
          {applied.actor !== '' && (
            <PersonFilter
              prefix="רק אירועים בחשבון"
              id={applied.actor}
              onRemove={() => goTo({ ...applied, actor: '' })}
            />
          )}
          {applied.target !== '' && (
            <PersonFilter
              prefix="רק אירועים על החשבון"
              id={applied.target}
              onRemove={() => goTo({ ...applied, target: '' })}
            />
          )}
        </ul>
      )}

      <p className="text-sm text-ink-muted">
        כל צפייה ביומן נרשמת ביומן עצמו. התאריכים לפי השעון של המכשיר הזה.
      </p>

      {current === null && <LoadingState />}

      {current !== null && current.error !== null && <Alert tone="error">{current.error}</Alert>}

      {current !== null && current.error === null && current.entries.length === 0 && (
        <p className="text-ink-muted">לא נמצאו אירועים.</p>
      )}

      {current !== null && current.entries.length > 0 && (
        <>
          <p className="text-sm text-ink-muted">
            מוצגים {current.entries.length} אירועים{current.nextCursor === null ? '' : ' · יש עוד'}
          </p>
          <ul role="list" className="flex flex-col gap-3">
            {current.entries.map((entry) => (
              <Entry key={entry.id} entry={entry} />
            ))}
          </ul>
        </>
      )}

      {moreError !== null && <Alert tone="error">{moreError}</Alert>}

      {current !== null && current.nextCursor !== null && (
        <div className="flex justify-center">
          <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>
            טעינת עוד אירועים
          </Button>
        </div>
      )}
    </Layout>
  );
};
