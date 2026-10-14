import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import type { AdminUserDetail } from '../../../api/adminUsersClient.js';
import { ApiError } from '../../../api/http.js';
import { ADMIN_USER_NOT_FOUND_MESSAGE, describeError } from '../../../api/messages.js';
import { Alert } from '../../../components/Alert.js';
import { Badge } from '../../../components/Badge.js';
import { Layout } from '../../../components/Layout.js';
import { Moment } from '../../../components/Moment.js';
import { LoadingState } from '../../../components/LoadingState.js';
import { useAdminUsersClient } from '../../../contexts/AdminUsersClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';
import {
  botStatusLabel,
  consentViaLabel,
  documentLabel,
  exchangeLabel,
  pauseReasonLabel,
  USER_STATUS_LABELS,
  USER_STATUS_TONES,
} from './display.js';

type Load =
  | { readonly state: 'loaded'; readonly id: string; readonly detail: AdminUserDetail }
  | { readonly state: 'failed'; readonly id: string; readonly message: string };

const Section = ({ title, children }: { readonly title: string; readonly children: ReactNode }) => (
  <section className="flex flex-col gap-3 rounded-xl border border-line p-4">
    <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
    {children}
  </section>
);

const Fact = ({
  term,
  ltr = false,
  children,
}: {
  readonly term: string;
  readonly ltr?: boolean;
  readonly children: ReactNode;
}) => (
  <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
    <dt className="shrink-0 text-sm text-ink-muted sm:w-40">{term}</dt>
    <dd className="min-w-0 break-all" dir={ltr ? 'ltr' : undefined}>
      <span className={ltr ? 'inline-block text-start' : undefined}>{children}</span>
    </dd>
  </div>
);

const LOG_LINK =
  'rounded-full text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent';

const Empty = ({ children }: { readonly children: ReactNode }) => (
  <p className="text-ink-muted">{children}</p>
);

export const AdminUserPage = () => {
  const client = useAdminUsersClient();
  const { id = '' } = useParams();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const [load, setLoad] = useState<Load | null>(null);

  useEffect(() => {
    let cancelled = false;
    client
      .getUser(id)
      .then((detail) => {
        if (!cancelled) setLoad({ state: 'loaded', id, detail });
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoad({
          state: 'failed',
          id,
          message:
            error instanceof ApiError && error.status === 404
              ? ADMIN_USER_NOT_FOUND_MESSAGE
              : describeError(error),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [client, id, redirectOnUnverified]);

  // An answer for another person (the address changed under us) is not shown for this one.
  const current = load !== null && load.id === id ? load : null;

  return (
    <Layout title="פרטי משתמש" maxWidth="lg">
      <Link
        to="/admin/users"
        className="self-start rounded-full text-sm font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        לכל המשתמשים
      </Link>

      {current === null && <LoadingState />}

      {current?.state === 'failed' && <Alert tone="error">{current.message}</Alert>}

      {current?.state === 'loaded' && <Person detail={current.detail} />}
    </Layout>
  );
};

const Person = ({ detail }: { readonly detail: AdminUserDetail }) => {
  const { user, consents, bots, events, truncated } = detail;
  return (
    <>
      <p className="text-ink-muted">הצפייה בדף הזה נרשמה ביומן האבטחה.</p>

      <Section title="חשבון">
        <dl className="flex flex-col gap-3">
          <Fact term="אימייל" ltr>
            {user.email}
          </Fact>
          <Fact term="שם">{user.displayName}</Fact>
          <Fact term="מזהה" ltr>
            {user.id}
          </Fact>
          <Fact term="מצב">
            <Badge tone={USER_STATUS_TONES[user.status]}>{USER_STATUS_LABELS[user.status]}</Badge>
          </Fact>
          <Fact term="תפקיד">{user.role === 'admin' ? 'מנהל' : 'משתמש'}</Fact>
          <Fact term="אימייל מאומת">{user.emailVerified ? 'כן' : 'לא'}</Fact>
          <Fact term="אימות דו-שלבי">{user.twoFactorEnabled ? 'מופעל' : 'כבוי'}</Fact>
          <Fact term="דרכי כניסה">
            {[user.signIn.password && 'סיסמה', user.signIn.google && 'Google']
              .filter((way): way is string => way !== false)
              .join(' · ')}
          </Fact>
          <Fact term="מסמכים">
            {user.legalCurrent ? (
              'אישר את הגרסה שבתוקף'
            ) : (
              <>
                לא אישר את הגרסה שבתוקף, והמוצר סגור בפניו עד שיאשר
                <span className="block text-sm text-ink-muted">
                  תנאים: {user.termsVersion ?? 'לא אישר'} · פרטיות:{' '}
                  {user.privacyVersion ?? 'לא אישר'}
                </span>
              </>
            )}
          </Fact>
          <Fact term="נרשם">
            <Moment iso={user.createdAt} />
          </Fact>
          <Fact term="כניסה אחרונה">
            {user.lastLoginAt === null ? 'לא נכנס עדיין' : <Moment iso={user.lastLoginAt} />}
          </Fact>
        </dl>
      </Section>

      <Section title="הסכמות">
        {consents.length === 0 ? (
          <Empty>אין הסכמות רשומות.</Empty>
        ) : (
          <>
            {truncated.consents && (
              <p className="text-sm text-ink-muted">מוצגות {consents.length} ההסכמות האחרונות.</p>
            )}
            <ul className="flex flex-col gap-2">
              {consents.map((consent, index) => (
                <li key={`${consent.document}-${consent.version}-${consent.at}-${String(index)}`}>
                  <p className="font-medium">
                    {documentLabel(consent.document)} · גרסה{' '}
                    <span dir="ltr" className="inline-block">
                      {consent.version}
                    </span>
                  </p>
                  <p className="text-sm text-ink-muted">
                    {consentViaLabel(consent.via)}
                    {consent.exchange !== null && (
                      <>
                        {' · '}
                        <bdi>{exchangeLabel(consent.exchange)}</bdi>
                      </>
                    )}{' '}
                    · <Moment iso={consent.at} />
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section title="בוטים">
        {bots.length === 0 ? (
          <Empty>אין בוטים.</Empty>
        ) : (
          <>
            {truncated.bots && (
              <p className="text-sm text-ink-muted">
                מוצגים {bots.length} הבוטים האחרונים, מתוך {user.botCount}.
              </p>
            )}
            <ul className="flex flex-col gap-3">
              {bots.map((bot) => (
                <li key={bot.id} className="flex flex-col gap-1">
                  <p className="font-medium">{bot.strategyName ?? 'אסטרטגיה לא ידועה'}</p>
                  <p className="text-sm text-ink-muted">
                    <bdi>{exchangeLabel(bot.exchange)}</bdi> · <bdi>{bot.accountLabel}</bdi>
                  </p>
                  <ul className="flex flex-wrap gap-2">
                    <li>
                      <Badge tone={bot.status === 'active' ? 'good' : 'neutral'}>
                        {botStatusLabel(bot.status)}
                      </Badge>
                    </li>
                    {bot.pauseReason !== null && (
                      <li>
                        <Badge tone="attention">{pauseReasonLabel(bot.pauseReason)}</Badge>
                      </li>
                    )}
                    {!bot.accountUsable && (
                      <li>
                        <Badge tone="bad">אין קישוריות</Badge>
                      </li>
                    )}
                  </ul>
                  <p className="text-sm text-ink-muted">
                    נוצר <Moment iso={bot.createdAt} /> ·{' '}
                    {bot.lastTradeAt === null ? (
                      'עוד לא סחר'
                    ) : (
                      <>
                        עסקה אחרונה <Moment iso={bot.lastTradeAt} />
                      </>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section title="אירועי אבטחה אחרונים">
        <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium">
          <Link to={`/admin/audit?actor=${user.id}`} className={LOG_LINK}>
            כל היומן של החשבון
          </Link>
          <Link to={`/admin/audit?target=${user.id}`} className={LOG_LINK}>
            מי צפה בחשבון הזה
          </Link>
        </p>
        {events.length === 0 ? (
          <Empty>אין אירועים רשומים.</Empty>
        ) : (
          <>
            {truncated.events && (
              <p className="text-sm text-ink-muted">מוצגים {events.length} האחרונים.</p>
            )}
            <ul className="flex flex-col gap-3">
              {events.map((event, index) => (
                <li
                  key={`${event.action}-${event.at}-${String(index)}`}
                  className="flex flex-col gap-1"
                >
                  <p className="flex flex-wrap items-center gap-2">
                    <span dir="ltr" className="font-medium">
                      {event.action}
                    </span>
                    {event.outcome === 'failure' && <Badge tone="bad">נכשל</Badge>}
                    {event.reason !== null && (
                      <span dir="ltr" className="text-sm text-ink-muted">
                        {event.reason}
                      </span>
                    )}
                  </p>
                  {/* Separate items, not one line of text: a Hebrew date, an address and a browser each keep
                      their own direction and wrap between them, never inside one. */}
                  <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-muted">
                    <Moment iso={event.at} />
                    {event.ip !== null && <bdi dir="ltr">{event.ip}</bdi>}
                    {(event.browser !== null || event.os !== null) && (
                      <bdi dir="ltr">
                        {[event.browser, event.os].filter((part) => part !== null).join(' · ')}
                      </bdi>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
    </>
  );
};
