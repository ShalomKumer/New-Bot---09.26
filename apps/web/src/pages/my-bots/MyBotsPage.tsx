import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert.js';
import { Layout } from '../../components/layout/Layout.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { MANAGE_YOURSELF } from './botNotes.js';
import { useMyBotsPage } from './useMyBotsPage.js';
import { BotRow } from './BotRow.js';
import { StartedNote } from './StartedNote.js';

/**
 * The page of the person's own bots: a card for each, and a note for every problem that stops
 * them.
 */
export const MyBotsPage = () => {
  const {
    connections,
    loadError,
    handleToggleStatus,
    handleRenameAccount,
    handleReplaceKey,
    handleDelete,
    started,
    hasSwitchedOffStrategy,
    hasReturnedStrategy,
    hasLostConnectivity,
  } = useMyBotsPage();

  return (
    <Layout title="בוטים" maxWidth="lg">
      {connections === null && <LoadingState />}

      {connections !== null && loadError !== null && <Alert tone="error">{loadError}</Alert>}

      {started !== undefined && <StartedNote connection={started} />}

      {connections !== null && loadError === null && hasSwitchedOffStrategy && (
        <Alert tone="info">
          אסטרטגיה אחת או יותר הושבתו על ידי מנהל. הבוטים שלהן הופסקו ולא סוחרים. {MANAGE_YOURSELF}
        </Alert>
      )}

      {connections !== null && loadError === null && hasReturnedStrategy && (
        <Alert tone="info">
          אסטרטגיה שהושבתה חזרה לפעילות. הבוטים שלה נשארו כבויים, ורק אתם יכולים להפעיל אותם.
        </Alert>
      )}

      {connections !== null && loadError === null && hasLostConnectivity && (
        <Alert tone="info">
          האתר לא מצליח להתחבר לתת-חשבון אחד או יותר, ולכן הבוטים שלהם לא יכולים לפעול.
        </Alert>
      )}

      {connections !== null && loadError === null && connections.length === 0 && (
        <p className="text-ink-muted">
          עדיין אין לך בוטים.{' '}
          <Link
            to="/strategies"
            className="font-medium text-accent underline-offset-4 hover:underline"
          >
            עברו לאסטרטגיות
          </Link>{' '}
          כדי להתחיל לסחור.
        </p>
      )}

      {connections !== null && connections.length > 0 && (
        <ul role="list" className="flex flex-col gap-3">
          {connections.map((connection) => (
            <BotRow
              key={connection.id}
              connection={connection}
              onToggleStatus={handleToggleStatus}
              onRenameAccount={handleRenameAccount}
              onReplaceKey={handleReplaceKey}
              onDelete={handleDelete}
            />
          ))}
        </ul>
      )}
    </Layout>
  );
};
