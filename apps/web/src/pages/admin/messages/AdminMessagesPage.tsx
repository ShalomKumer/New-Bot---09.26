import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { contactTopicSchema } from '@app/shared';
import type {
  AdminMessage,
  AdminMessageSender,
  ListAdminMessagesQuery,
} from '../../../api/adminMessagesClient.js';
import { describeError } from '../../../api/messages.js';
import { Alert } from '../../../components/ui/Alert.js';
import { Badge } from '../../../components/ui/Badge.js';
import { Button } from '../../../components/ui/Button.js';
import { Layout } from '../../../components/layout/Layout.js';
import { LoadingState } from '../../../components/ui/LoadingState.js';
import { Moment } from '../../../components/ui/Moment.js';
import { useAdminMessagesClient } from '../../../contexts/AdminMessagesClientContext.js';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { focusPageHeading } from '../../../hooks/focusPageHeading.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';
import { CONTACT_TOPIC_LABELS } from '../../../lib/contactTopics.js';
import { labelOr } from '../../../lib/labels.js';

type State = 'open' | 'handled';

/** The state in the address: anything but `handled` (a value edited by hand included) is the open ones. */
const stateOf = (search: string): State =>
  new URLSearchParams(search).get('state') === 'handled' ? 'handled' : 'open';

/** One look at the address: a new object for every navigation, so asking again with the same state looks again. */
interface Search {
  readonly state: State;
}

interface Loaded {
  /** The search these messages answer; an answer for an older search is never shown. */
  readonly search: Search;
  readonly messages: readonly AdminMessage[];
  readonly nextCursor: string | null;
  readonly error: string | null;
}

interface More {
  readonly search: Search;
  readonly busy: boolean;
  readonly error: string | null;
}

const queryOf = (search: Search, cursor?: string): ListAdminMessagesQuery => ({
  state: search.state,
  ...(cursor === undefined ? {} : { cursor }),
});

/** The topic in words; a topic this page has no words for (a newer API) is shown as it came. */
const topicLabel = (topic: string): string =>
  contactTopicSchema.safeParse(topic).success ? labelOr(CONTACT_TOPIC_LABELS, topic) : topic;

const LINK =
  'rounded-full text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent';

const REPLY_SUBJECT = 'בנוגע לפנייה שלך';

/** The words a screen reader needs to tell two identical buttons apart. */
const whoOf = (from: AdminMessageSender): string =>
  from.kind === 'visitor' ? from.email : (from.email ?? 'חשבון שנמחק');

const Sender = ({ from }: { readonly from: AdminMessageSender }) => {
  if (from.kind === 'visitor') {
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <Badge tone="attention">כתובת לא מאומתת</Badge>
        <bdi dir="ltr" className="break-all">
          {from.email}
        </bdi>
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      {from.emailVerified === false && <Badge tone="attention">הכתובת בחשבון לא אומתה</Badge>}
      {from.emailVerified === true && <Badge tone="good">חשבון מאומת</Badge>}
      {from.email === null ? (
        <>
          <span className="text-ink-muted">חשבון שנמחק</span>
          <bdi dir="ltr">{from.userId}</bdi>
        </>
      ) : (
        <Link to={`/admin/users/${from.userId}`} dir="ltr" className={`${LINK} break-all`}>
          {from.email}
        </Link>
      )}
    </p>
  );
};

const Message = ({
  message,
  busy,
  error,
  onHandled,
}: {
  readonly message: AdminMessage;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onHandled: (id: string) => void;
}) => {
  const address = message.from.email;
  return (
    <li
      id={`message-${message.id}`}
      // Not in the tab order, but it can take the focus: after one is marked handled, the next gets it.
      tabIndex={-1}
      className="flex flex-col gap-2 rounded-xl border border-line p-4 outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{topicLabel(message.topic)}</span>
        {message.state === 'handled' && <Badge tone="good">טופלה</Badge>}
      </p>
      <Sender from={message.from} />
      {/* The text as typed: plain text, never markup and never turned into links. Each line has a direction of its
          own - a message that mixes Hebrew and English lines would otherwise read the second language backwards. */}
      <p className="flex flex-col whitespace-pre-wrap break-words leading-7">
        {message.message.split('\n').map((line, index) => (
          // The lines of one text, in a fixed order: the position is their identity.
          <span key={index} dir="auto" className="block min-h-7">
            {line.replace(/\r$/, '')}
          </span>
        ))}
      </p>
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-muted">
        <Moment iso={message.at} />
        {message.handledAt !== null && (
          <span>
            טופלה <Moment iso={message.handledAt} />
          </span>
        )}
      </p>
      {error !== null && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap items-center gap-x-4">
        {address !== null && (
          <a
            href={`mailto:${encodeURIComponent(address).replace('%40', '@')}?subject=${encodeURIComponent(REPLY_SUBJECT)}`}
            className={`${LINK} inline-flex h-11 items-center px-3 text-sm font-medium`}
          >
            השב במייל
          </a>
        )}
        {message.state === 'open' && (
          <Button
            variant="secondary"
            loading={busy}
            aria-label={`סימון כטופלה: ${topicLabel(message.topic)} מאת ${whoOf(message.from)}`}
            onClick={() => onHandled(message.id)}
          >
            סימון כטופלה
          </Button>
        )}
      </div>
    </li>
  );
};

/**
 * The operator's inbox: what people wrote from the contact page, the open ones first. The filter lives in
 * the address; the one action marks a message handled and changes nothing else.
 */
export const AdminMessagesPage = () => {
  const client = useAdminMessagesClient();
  const announce = useAnnounce();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const location = useLocation();

  const search = useMemo<Search>(
    () => ({ state: stateOf(location.search) }),
    // A new object for every navigation (the key), even to the same address: asking again looks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [location.key, location.search],
  );

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [more, setMore] = useState<More | null>(null);
  const [handling, setHandling] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ readonly id: string; readonly text: string } | null>(
    null,
  );
  // The message that takes the focus after a re-render (the next one after a message left the list, or the
  // first of a page just added); `null` means the heading, for a list that is now empty.
  const focusAfter = useRef<{ readonly id: string | null } | null>(null);
  // The search on screen NOW, for an answer that arrives later to compare itself with: a stale one changes
  // nothing - not the list, not the busy button, not what is said to a screen reader.
  const latestSearch = useRef(search);
  useEffect(() => {
    latestSearch.current = search;
  });

  useEffect(() => {
    let cancelled = false;
    client
      .listMessages(queryOf(search))
      .then((page) => {
        if (cancelled) return;
        setLoaded({ search, messages: page.messages, nextCursor: page.nextCursor, error: null });
        announce(
          page.messages.length === 0
            ? 'אין פניות'
            : `נמצאו ${String(page.messages.length)} פניות${page.nextCursor === null ? '' : ', ויש עוד'}`,
        );
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoaded({ search, messages: [], nextCursor: null, error: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [client, search, announce, redirectOnUnverified]);

  useEffect(() => {
    const target = focusAfter.current;
    if (target === null) return;
    focusAfter.current = null;
    if (target.id === null) focusPageHeading();
    else document.getElementById(`message-${target.id}`)?.focus();
  });

  // An answer for a search that is no longer the one on screen is not shown (the spinner is).
  const current = loaded !== null && loaded.search === search ? loaded : null;
  const moreNow = more !== null && more.search === search ? more : null;
  const loadingMore = moreNow?.busy === true;
  const moreError = moreNow?.error ?? null;

  const loadMore = async () => {
    if (current === null || current.nextCursor === null || loadingMore) return;
    const asked = current.search;
    setMore({ search: asked, busy: true, error: null });
    try {
      const page = await client.listMessages(queryOf(asked, current.nextCursor));
      if (latestSearch.current !== asked) return;
      setLoaded((now) =>
        now !== null && now.search === asked
          ? { ...now, messages: [...now.messages, ...page.messages], nextCursor: page.nextCursor }
          : now,
      );
      setMore({ search: asked, busy: false, error: null });
      focusAfter.current = page.messages[0] === undefined ? null : { id: page.messages[0].id };
      announce(`נטענו עוד ${String(page.messages.length)} פניות`);
    } catch (error: unknown) {
      if (latestSearch.current !== asked) return;
      setMore({
        search: asked,
        busy: false,
        error: redirectOnUnverified(error) ? null : describeError(error),
      });
    }
  };

  const markHandled = async (id: string) => {
    if (current === null || handling !== null) return;
    const asked = current.search;
    setHandling(id);
    setRowError(null);
    try {
      await client.markHandled(id);
      if (latestSearch.current !== asked) return;
      // The focus goes to the message that took its place, or the one before it, or the heading.
      const index = current.messages.findIndex((message) => message.id === id);
      const rest = current.messages.filter((message) => message.id !== id);
      focusAfter.current = { id: (rest[index] ?? rest[index - 1])?.id ?? null };
      setLoaded((now) =>
        now !== null && now.search === asked
          ? { ...now, messages: now.messages.filter((message) => message.id !== id) }
          : now,
      );
      announce('הפנייה סומנה כטופלה');
    } catch (error: unknown) {
      if (latestSearch.current !== asked) return;
      if (!redirectOnUnverified(error)) setRowError({ id, text: describeError(error) });
    } finally {
      setHandling((now) => (now === id ? null : now));
    }
  };

  const showing = search.state;
  return (
    <Layout title="פניות" maxWidth="lg">
      <nav aria-label="סינון פניות" className="flex flex-wrap gap-2">
        {(
          [
            ['open', 'פתוחות', '/admin/messages'],
            ['handled', 'שטופלו', '/admin/messages?state=handled'],
          ] as const
        ).map(([state, label, to]) => (
          <Link
            key={state}
            to={to}
            aria-current={showing === state ? 'page' : undefined}
            className={
              'inline-flex h-11 items-center rounded-full border px-5 text-sm font-medium tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
              (showing === state
                ? 'border-accent bg-accent/10 text-ink'
                : 'border-line text-ink-muted hover:bg-surface-secondary hover:text-ink')
            }
          >
            {label}
          </Link>
        ))}
      </nav>

      <Alert tone="info" silent>
        כתובת של מי שכתב בלי להתחבר לא אומתה. אל תשנו דבר בחשבון על סמך פנייה כזו: השיבו לכתובת
        שרשומה בחשבון, ובדקו שהכותב הוא הבעלים. כל צפייה בתיבה נרשמת ביומן האבטחה.
      </Alert>

      {current === null && <LoadingState />}

      {current !== null && current.error !== null && <Alert tone="error">{current.error}</Alert>}

      {current !== null && current.error === null && current.messages.length === 0 && (
        <p className="text-ink-muted">
          {showing === 'open' ? 'אין פניות פתוחות.' : 'אין פניות שטופלו.'}
        </p>
      )}

      {current !== null && current.messages.length > 0 && (
        <>
          <p className="text-sm text-ink-muted">
            מוצגות {current.messages.length} פניות{current.nextCursor === null ? '' : ' · יש עוד'}
          </p>
          <ul role="list" className="flex flex-col gap-3">
            {current.messages.map((message) => (
              <Message
                key={message.id}
                message={message}
                busy={handling === message.id}
                error={rowError?.id === message.id ? rowError.text : null}
                onHandled={(id) => void markHandled(id)}
              />
            ))}
          </ul>
        </>
      )}

      {moreError !== null && <Alert tone="error">{moreError}</Alert>}

      {current !== null && current.nextCursor !== null && (
        <div className="flex justify-center">
          <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>
            טעינת עוד פניות
          </Button>
        </div>
      )}
    </Layout>
  );
};
