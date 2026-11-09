import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import {
  legalStandingSchema,
  userStatusSchema,
  type LegalStanding,
  type UserStatus,
} from '@app/shared';
import type { AdminUserSummary, ListAdminUsersQuery } from '../../../api/adminUsersClient.js';
import { describeError } from '../../../api/messages.js';
import { Alert } from '../../../components/ui/Alert.js';
import { Badge, type BadgeTone } from '../../../components/ui/Badge.js';
import { Button } from '../../../components/ui/Button.js';
import { Input } from '../../../components/ui/Input.js';
import { Layout } from '../../../components/layout/Layout.js';
import { LoadingState } from '../../../components/ui/LoadingState.js';
import { Select } from '../../../components/ui/Select.js';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { useAdminUsersClient } from '../../../contexts/AdminUsersClientContext.js';
import { useAuth } from '../../../contexts/AuthContext.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';
import { formatDay } from '../../../lib/dateTime.js';
import { LEGAL_STANDING_LABELS, USER_STATUS_LABELS, USER_STATUS_TONES } from './display.js';

/**
 * What the page is asked. The account's state and where it stands on the documents are kept in the address
 * of the page, so a view can be linked to (the consents report does), reloaded and walked back to. What was
 * TYPED in the search is not: it is somebody's address, and an address is read by every log along the way.
 * It lives in the history entry of the page (`location.state`), which stays in this browser.
 */
interface Filters {
  readonly q: string;
  readonly status: UserStatus | '';
  readonly legal: LegalStanding | '';
}

const Q_MAX = 254;

/** The filters of a place in the history. What is not a filter (or not a valid one) is dropped, never an error. */
const filtersOf = (search: string, state: unknown, personId: string | undefined): Filters => {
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
const paramsOf = (filters: Filters): URLSearchParams => {
  const params = new URLSearchParams();
  if (filters.status !== '') params.set('status', filters.status);
  if (filters.legal !== '') params.set('legal', filters.legal);
  return params;
};

const queryOf = (filters: Filters, cursor?: string): ListAdminUsersQuery => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.status === '' ? {} : { status: filters.status }),
  ...(filters.legal === '' ? {} : { legal: filters.legal }),
  ...(cursor === undefined ? {} : { cursor }),
});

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

/** Only what is out of the ordinary: an active, verified account that has accepted the documents says nothing. */
const FlagsOf = ({ user }: { readonly user: AdminUserSummary }) => {
  const flags: { readonly key: string; readonly tone: BadgeTone; readonly text: string }[] = [];
  if (user.status !== 'active') {
    flags.push({
      key: 'status',
      tone: USER_STATUS_TONES[user.status],
      text: USER_STATUS_LABELS[user.status],
    });
  }
  if (user.role === 'admin') flags.push({ key: 'admin', tone: 'neutral', text: 'מנהל' });
  if (!user.emailVerified) flags.push({ key: 'email', tone: 'attention', text: 'אימייל לא מאומת' });
  if (user.twoFactorEnabled) {
    flags.push({ key: 'two-factor', tone: 'neutral', text: 'אימות דו-שלבי' });
  }
  if (!user.legalCurrent) {
    flags.push({ key: 'legal', tone: 'attention', text: 'לא אישר את המסמכים בתוקף' });
  }
  if (flags.length === 0) return null;
  return (
    <ul role="list" className="flex flex-wrap gap-2">
      {flags.map((flag) => (
        <li key={flag.key}>
          <Badge tone={flag.tone}>{flag.text}</Badge>
        </li>
      ))}
    </ul>
  );
};

export const AdminUsersPage = () => {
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
  const [draft, setDraft] = useState<Filters>(search.filters);
  const [draftOf, setDraftOf] = useState<Search>(search);
  if (draftOf !== search) {
    setDraftOf(search);
    setDraft(search.filters);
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

  return (
    <Layout title="משתמשים" maxWidth="lg">
      <form
        role="search"
        aria-label="חיפוש משתמשים"
        onSubmit={submit}
        className="flex flex-col gap-4"
      >
        <Input
          label="חיפוש לפי תחילת אימייל או מזהה"
          type="text"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          maxLength={Q_MAX}
          value={draft.q}
          onChange={(event) => setDraft({ ...draft, q: event.target.value })}
        />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="sm:w-44">
            <Select
              label="מצב החשבון"
              value={draft.status}
              onChange={(event) => {
                const parsed = userStatusSchema.safeParse(event.target.value);
                setDraft({ ...draft, status: parsed.success ? parsed.data : '' });
              }}
            >
              <option value="">הכול</option>
              {userStatusSchema.options.map((status) => (
                <option key={status} value={status}>
                  {USER_STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
          </div>
          <div className="sm:w-72">
            <Select
              label="מצב המסמכים"
              value={draft.legal}
              onChange={(event) => {
                const parsed = legalStandingSchema.safeParse(event.target.value);
                setDraft({ ...draft, legal: parsed.success ? parsed.data : '' });
              }}
            >
              <option value="">הכול</option>
              {legalStandingSchema.options.map((standing) => (
                <option key={standing} value={standing}>
                  {LEGAL_STANDING_LABELS[standing]}
                </option>
              ))}
            </Select>
          </div>
          <Button type="submit">חיפוש</Button>
        </div>
      </form>

      <p className="text-sm text-ink-muted">
        כל צפייה בדף הזה ובפרטי משתמש נרשמת ביומן האבטחה. הטקסט שמוקלד בחיפוש לא נרשם שם, ולא מופיע
        בכתובת הדף.
      </p>

      {current === null && <LoadingState />}

      {current !== null && current.error !== null && <Alert tone="error">{current.error}</Alert>}

      {current !== null && current.error === null && current.users.length === 0 && (
        <p className="text-ink-muted">לא נמצאו משתמשים.</p>
      )}

      {current !== null && current.users.length > 0 && (
        <>
          <p className="text-sm text-ink-muted">
            מוצגים {current.users.length} משתמשים{current.nextCursor === null ? '' : ' · יש עוד'}
          </p>
          <ul role="list" className="flex flex-col gap-3">
            {current.users.map((user) => (
              <li
                key={user.id}
                className="relative flex flex-col gap-2 rounded-xl border border-line p-4 transition-colors hover:bg-surface-secondary"
              >
                {/* One link covers the whole card, the way the strategies list does it. */}
                <h2 className="min-w-0 font-medium">
                  <Link
                    id={`user-${user.id}`}
                    to={`/admin/users/${user.id}`}
                    dir="ltr"
                    className="break-all outline-hidden after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-accent"
                  >
                    {user.email}
                  </Link>
                </h2>
                <p className="text-sm text-ink-muted">{user.displayName}</p>
                <FlagsOf user={user} />
                <p className="text-sm text-ink-muted">
                  נרשם ב-{formatDay(user.createdAt)}
                  {user.lastLoginAt === null
                    ? ' · לא נכנס עדיין'
                    : ` · כניסה אחרונה ${formatDay(user.lastLoginAt)}`}
                  {user.botCount > 0 && ` · ${String(user.botCount)} בוטים`}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}

      {moreError !== null && <Alert tone="error">{moreError}</Alert>}

      {current !== null && current.nextCursor !== null && (
        <div className="flex justify-center">
          <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>
            טעינת עוד משתמשים
          </Button>
        </div>
      )}
    </Layout>
  );
};
