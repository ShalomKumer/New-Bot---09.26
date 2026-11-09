import { Alert } from '../../../components/ui/Alert.js';
import { Button } from '../../../components/ui/Button.js';
import { Layout } from '../../../components/layout/Layout.js';
import { LoadingState } from '../../../components/ui/LoadingState.js';
import { Moment } from '../../../components/ui/Moment.js';
import { useAdminConsentsPage } from './useAdminConsentsPage.js';
import { Report } from './Report.js';

/**
 * The operator's consents report: counts of who accepted the documents in force, and of the bots
 * by the risk disclosure on record.
 */
export const AdminConsentsPage = () => {
  const { setRun, load, current } = useAdminConsentsPage();

  return (
    <Layout title="הסכמות" maxWidth="lg">
      <p className="text-ink-muted">
        כמה חשבונות אישרו את המסמכים בתוקף, ומי עוד לא. כל צפייה בדוח נרשמת ביומן האבטחה.
      </p>

      {current === null && <LoadingState />}

      {current?.state === 'failed' && <Alert tone="error">{current.message}</Alert>}

      {current?.state === 'loaded' && (
        <>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-muted">
            <span>
              נכון ל-
              <Moment iso={current.at} />
            </span>
          </p>
          <Report report={current.report} />
        </>
      )}

      {/* Mounted from the first answer on, and busy while a look is out: pressing it must not take the
          button from under a keyboard user's focus. */}
      {load !== null && (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            loading={current === null}
            onClick={() => setRun((now) => now + 1)}
          >
            רענון
          </Button>
        </div>
      )}
    </Layout>
  );
};
