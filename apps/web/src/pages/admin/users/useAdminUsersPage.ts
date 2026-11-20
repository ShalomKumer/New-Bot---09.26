import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import type { AdminUserSummary } from '../../../api/adminUsersClient.js';
import { describeError } from '../../../api/messages.js';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { useAdminUsersClient } from '../../../contexts/AdminUsersClientContext.js';
import { useAuth } from '../../../contexts/AuthContext.js';
import { useFocusFirstInvalid } from '../../../hooks/useFocusFirstInvalid.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';
import { Q_MAX, filtersOf, paramsOf, queryOf, type Filters } from './userFilters.js';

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
  /** The search these people answer; an answer for an older search is never shown. */
  readonly search: Search;
  readonly users: readonly AdminUserSummary[];
  readonly nextCursor: string | null;
  readonly error: string | null;
}

/**
 * The people list's state: the search in the address and the form's draft of it, the first page
 * of people, and loading more, each answer kept to the search it belongs to.
 */
export const useAdminUsersPage = () => {
  const client = useAdminUsersClient();
  const announce = useAnnounce();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const location = useLocation();
  const { user } = useAuth();
  const [, setSearchParams] = useSearchParams();

  const search = useMemo<Search>(
    () => ({ filters: filtersOf(location.search, location.state, user?.id) }),
    // A new object for every navigation (the key), even to the same address: asking again looks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [location.key, location.search],
  );

  // The fields hold a draft until "חיפוש" is pressed. They follow the address when it moves under them
  // (back, forward, a link from the consents report) - set while rendering, not in an effect, so the form
  // is never one frame behind.
  const [draft, setDraftNow] = useState<Filters>(search.filters);
  // What is wrong with the typed search (too long); the field says it and never cuts what was pasted (rule 24 of docs/design.md).
  const [qError, setQError] = useState<string | undefined>(undefined);
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();
  /** Changing the search text takes the mistake of the last try away: it is about the text that was typed then, not about the selects. */
  const setDraft = (next: Filters) => {
    if (next.q !== draft.q) setQError(undefined);
    setDraftNow(next);
  };
  const [draftOf, setDraftOf] = useState<Search>(search);
  if (draftOf !== search) {
    setDraftOf(search);
    setDraftNow(search.filters);
    // The mistake belonged to the text that is no longer in the field.
    setQError(undefined);
  }

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [more, setMore] = useState<More | null>(null);
  // The first person of a page just added: the focus goes there, so the button that was pressed
  // (which disappears on the last page) does not leave a keyboard user at the top of the page.
  const focusAfterLoad = useRef<string | null>(null);
  // The search on screen NOW (once it has been drawn), for an answer that arrives later to compare itself
  // with: a "load more" whose search is no longer the one on screen - a new search, Back or Forward - is
  // stale, and a stale answer changes nothing: not the list, not the busy button, not what is said to a
  // screen reader, not where the focus goes.
  const latestSearch = useRef(search);
  useEffect(() => {
    latestSearch.current = search;
  });

  useEffect(() => {
    let cancelled = false;
    client
      .listUsers(queryOf(search.filters))
      .then((page) => {
        if (cancelled) return;
        setLoaded({ search, users: page.users, nextCursor: page.nextCursor, error: null });
        announce(
          page.users.length === 0
            ? 'לא נמצאו משתמשים'
            : `נמצאו ${String(page.users.length)} משתמשים${page.nextCursor === null ? '' : ', ויש עוד'}`,
        );
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoaded({ search, users: [], nextCursor: null, error: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [client, search, announce, redirectOnUnverified]);

  useEffect(() => {
    const id = focusAfterLoad.current;
    if (id === null) return;
    focusAfterLoad.current = null;
    document.getElementById(`user-${id}`)?.focus();
  });

  // An answer for a search that is no longer the one on screen is not shown (the spinner is).
  const current = loaded !== null && loaded.search === search ? loaded : null;
  // The same for a "load more": it belongs to the search it was pressed on, so on any other it is neither
  // busy nor failed.
  const moreNow = more !== null && more.search === search ? more : null;
  const loadingMore = moreNow?.busy === true;
  const moreError = moreNow?.error ?? null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const filters = { ...draft, q: draft.q.trim() };
    if (filters.q.length > Q_MAX) {
      setQError(`החיפוש ארוך מדי: עד ${String(Q_MAX)} תווים`);
      focusFirstInvalid();
      return;
    }
    setSearchParams(
      paramsOf(filters),
      filters.q === '' ? undefined : { state: { q: filters.q, by: user?.id } },
    );
  };

  const loadMore = async () => {
    if (current === null || current.nextCursor === null || loadingMore) return;
    const asked = current.search;
    setMore({ search: asked, busy: true, error: null });
    try {
      const page = await client.listUsers(queryOf(asked.filters, current.nextCursor));
      if (latestSearch.current !== asked) return;
      setLoaded((now) =>
        now !== null && now.search === asked
          ? { ...now, users: [...now.users, ...page.users], nextCursor: page.nextCursor }
          : now,
      );
      setMore({ search: asked, busy: false, error: null });
      focusAfterLoad.current = page.users[0]?.id ?? null;
      announce(`נטענו עוד ${String(page.users.length)} משתמשים`);
    } catch (error: unknown) {
      if (latestSearch.current !== asked) return;
      setMore({
        search: asked,
        busy: false,
        error: redirectOnUnverified(error) ? null : describeError(error),
      });
    }
  };

  return { formRef, draft, setDraft, qError, current, loadingMore, moreError, submit, loadMore };
};
