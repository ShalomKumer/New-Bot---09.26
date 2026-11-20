import { AdminPage } from '../../../dna/admin/AdminPage.js';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { Button } from '../../../dna/ui/buttons/Button.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { Moment } from '../../../dna/ui/Moment.js';
import { useAdminConsentsPage } from './useAdminConsentsPage.js';
import { Report } from './Report.js';

/**
 * The operator's consents report (docs/design/admin.md, "The consents report"): clean cards of counts, no character. Counts of who
 * accepted the documents in force, and of the bots by the risk disclosure on record.
 */
export const AdminConsentsPage = () => {
  const { setRun, load, current } = useAdminConsentsPage();

  return (
    <AdminPage title="הסכמות">
      <p className="text-muted">
        כמה חשבונות אישרו את המסמכים בתוקף, ומי עוד לא. כל צפייה בדוח נרשמת ביומן האבטחה.
      </p>

      {current === null && <LoadingState />}

      {current?.state === 'failed' && <Alert tone="error">{current.message}</Alert>}

      {current?.state === 'loaded' && (
        <>
          <p className="text-small text-muted">
            נכון ל-
            <Moment iso={current.at} />
          </p>
          <Report report={current.report} />
        </>
      )}

      {/* Mounted from the first answer on, and busy while a look is out: pressing it must not take the
          button from under a keyboard user's focus. */}
      {load !== null && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            loading={current === null}
            onClick={() => setRun((now) => now + 1)}
          >
            רענון
          </Button>
        </div>
      )}
    </AdminPage>
  );
};
