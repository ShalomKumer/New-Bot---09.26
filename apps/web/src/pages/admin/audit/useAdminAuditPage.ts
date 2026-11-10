import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import type { AdminAuditEntry } from '../../../api/adminAuditClient.js';
import { describeError } from '../../../api/messages.js';
import { useAdminAuditClient } from '../../../contexts/AdminAuditClientContext.js';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { useFocusFirstInvalid } from '../../../hooks/useFocusFirstInvalid.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';
import { filtersOf, paramsOf, queryOf, type Filters } from './auditFilters.js';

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
const RANGE_ERROR = 'תאריך הסיום קודם לתאריך ההתחלה';

/**
 * The security log page's state: the filters in the address and the form's draft of them, the
 * first page of entries, and loading more, each answer kept to the search it belongs to.
 */
export const useAdminAuditPage = () => {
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

  return {
    formRef,
    draft,
    setDraft,
    rangeError,
    setRangeError,
    current,
    loadingMore,
    moreError,
    goTo,
    submit,
    loadMore,
    applied,
  };
};
