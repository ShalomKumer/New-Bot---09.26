import { Link } from 'react-router';
import { Alert } from '../../../components/ui/Alert.js';
import { Button } from '../../../components/ui/Button.js';
import { Layout } from '../../../components/layout/Layout.js';
import { LoadingState } from '../../../components/ui/LoadingState.js';
import { useAdminMessagesPage } from './useAdminMessagesPage.js';
import { Message } from './Message.js';

/**
 * The operator's inbox: what people wrote from the contact page, the open ones first. The filter lives in
 * the address; the one action marks a message handled and changes nothing else.
 */
export const AdminMessagesPage = () => {
  const { handling, rowError, current, loadingMore, moreError, loadMore, markHandled, showing } =
    useAdminMessagesPage();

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
