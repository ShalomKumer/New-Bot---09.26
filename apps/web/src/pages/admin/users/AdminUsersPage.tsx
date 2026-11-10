import { Link } from 'react-router';
import { legalStandingSchema, userStatusSchema } from '@app/shared';
import { Alert } from '../../../components/ui/Alert.js';
import { Button } from '../../../components/ui/Button.js';
import { Input } from '../../../components/ui/Input.js';
import { Layout } from '../../../components/layout/Layout.js';
import { LoadingState } from '../../../components/ui/LoadingState.js';
import { Select } from '../../../components/ui/Select.js';
import { formatDay } from '../../../lib/dateTime.js';
import { LEGAL_STANDING_LABELS, USER_STATUS_LABELS } from './display.js';
import { Q_MAX } from './userFilters.js';
import { useAdminUsersPage } from './useAdminUsersPage.js';
import { FlagsOf } from './FlagsOf.js';

/**
 * The operator's list of the people who have an account: a search form, and the people newest
 * first, with a way to load more.
 */
export const AdminUsersPage = () => {
  const { draft, setDraft, current, loadingMore, moreError, submit, loadMore } =
    useAdminUsersPage();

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
