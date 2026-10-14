import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { userStatusSchema, type UserStatus } from '@app/shared';
import type { AdminUserSummary } from '../../../api/adminUsersClient.js';
import { describeError } from '../../../api/messages.js';
import { Alert } from '../../../components/Alert.js';
import { Badge, type BadgeTone } from '../../../components/Badge.js';
import { Button } from '../../../components/Button.js';
import { Input } from '../../../components/Input.js';
import { Layout } from '../../../components/Layout.js';
import { LoadingState } from '../../../components/LoadingState.js';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { useAdminUsersClient } from '../../../contexts/AdminUsersClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';
import { formatDay } from '../../../lib/dateTime.js';
import { USER_STATUS_LABELS, USER_STATUS_TONES } from './display.js';

/** What a search was asked: a new object each time it is submitted, so searching again looks again. */
interface Search {
  readonly q: string;
  readonly status: UserStatus | '';
}

interface Loaded {
  /** The search these people answer; an answer for an older search is never shown. */
  readonly search: Search;
  readonly users: readonly AdminUserSummary[];
  readonly nextCursor: string | null;
  readonly error: string | null;
}

const SELECT_CLASS =
  'h-11 w-full rounded-xl border border-line-strong bg-surface px-4 text-base text-ink transition-colors focus:outline-2 focus:outline-offset-0 focus:outline-accent';

const queryOf = (search: Search, cursor?: string) => ({
  ...(search.q === '' ? {} : { q: search.q }),
  ...(search.status === '' ? {} : { status: search.status }),
  ...(cursor === undefined ? {} : { cursor }),
});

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
    <ul className="flex flex-wrap gap-2">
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
  const statusId = useId();

  const [draftQ, setDraftQ] = useState('');
  const [draftStatus, setDraftStatus] = useState<UserStatus | ''>('');
  const [search, setSearch] = useState<Search>({ q: '', status: '' });
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  // The first person of a page just added: the focus goes there, so the button that was pressed
  // (which disappears on the last page) does not leave a keyboard user at the top of the page.
  const focusAfterLoad = useRef<string | null>(null);
  // Which "load more" is the one that counts: a new search (or a newer press) makes an older one
  // stale, and a stale answer changes nothing - not the list, not the busy button, not what is said
  // to a screen reader, not where the focus goes.
  const loadMoreRun = useRef(0);

  useEffect(() => {
    let cancelled = false;
    client
      .listUsers(queryOf(search))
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

  const submit = (event: FormEvent) => {
    event.preventDefault();
    loadMoreRun.current += 1;
    setLoadingMore(false);
    setMoreError(null);
    setSearch({ q: draftQ.trim(), status: draftStatus });
  };

  const loadMore = async () => {
    if (current === null || current.nextCursor === null || loadingMore) return;
    loadMoreRun.current += 1;
    const run = loadMoreRun.current;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await client.listUsers(queryOf(current.search, current.nextCursor));
      if (run !== loadMoreRun.current) return;
      setLoaded((now) =>
        now !== null && now.search === current.search
          ? { ...now, users: [...now.users, ...page.users], nextCursor: page.nextCursor }
          : now,
      );
      focusAfterLoad.current = page.users[0]?.id ?? null;
      announce(`נטענו עוד ${String(page.users.length)} משתמשים`);
    } catch (error: unknown) {
      if (run !== loadMoreRun.current) return;
      if (!redirectOnUnverified(error)) setMoreError(describeError(error));
    } finally {
      if (run === loadMoreRun.current) setLoadingMore(false);
    }
  };

  return (
    <Layout title="משתמשים" maxWidth="lg">
      <form
        role="search"
        aria-label="חיפוש משתמשים"
        onSubmit={submit}
        className="flex flex-col gap-4 sm:flex-row sm:items-end"
      >
        <div className="min-w-0 flex-1">
          <Input
            label="חיפוש לפי תחילת אימייל או מזהה"
            type="text"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            maxLength={254}
            value={draftQ}
            onChange={(event) => setDraftQ(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5 sm:w-40">
          <label htmlFor={statusId} className="text-sm font-medium">
            מצב החשבון
          </label>
          <select
            id={statusId}
            value={draftStatus}
            onChange={(event) => {
              const parsed = userStatusSchema.safeParse(event.target.value);
              setDraftStatus(parsed.success ? parsed.data : '');
            }}
            className={SELECT_CLASS}
          >
            <option value="">הכול</option>
            {userStatusSchema.options.map((status) => (
              <option key={status} value={status}>
                {USER_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit">חיפוש</Button>
      </form>

      <p className="text-sm text-ink-muted">
        כל צפייה בדף הזה ובפרטי משתמש נרשמת ביומן האבטחה. הטקסט שמוקלד בחיפוש לא נרשם שם.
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
          <ul className="flex flex-col gap-3">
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
