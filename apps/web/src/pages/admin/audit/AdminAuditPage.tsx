import { AdminPage } from '../../../dna/admin/AdminPage.js';
import { RecordNote } from '../../../dna/admin/RecordNote.js';
import { RowsCard } from '../../../dna/admin/RowsCard.js';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { Button } from '../../../dna/ui/buttons/Button.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { useAdminAuditPage } from './useAdminAuditPage.js';
import { AuditFilterCard } from './AuditFilterCard.js';
import { Entry } from './Entry.js';
import { PersonFilter } from './PersonFilter.js';

/**
 * The operator's security log (docs/design/admin.md, "The security log"): a filter on a clean card, and the entries newest first, fifty a
 * page, as rows in one card - no panel, because an entry has no page of its own and everything it has is in its row.
 */
export const AdminAuditPage = () => {
  const {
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
  } = useAdminAuditPage();

  return (
    <AdminPage title="יומן אבטחה">
      <AuditFilterCard
        formRef={formRef}
        draft={draft}
        setDraft={setDraft}
        rangeError={rangeError}
        setRangeError={setRangeError}
        submit={submit}
        goTo={goTo}
        applied={applied}
      />

      {(applied.actor !== '' || applied.target !== '') && (
        <ul role="list" className="flex flex-col gap-2">
          {applied.actor !== '' && (
            <PersonFilter
              prefix="רק אירועים בחשבון"
              id={applied.actor}
              onRemove={() => goTo({ ...applied, actor: '' })}
            />
          )}
          {applied.target !== '' && (
            <PersonFilter
              prefix="רק אירועים על החשבון"
              id={applied.target}
              onRemove={() => goTo({ ...applied, target: '' })}
            />
          )}
        </ul>
      )}

      <RecordNote>כל צפייה ביומן נרשמת ביומן עצמו. התאריכים לפי השעון של המכשיר הזה.</RecordNote>

      {current === null && <LoadingState />}

      {current !== null && current.error !== null && <Alert tone="error">{current.error}</Alert>}

      {current !== null && current.error === null && current.entries.length === 0 && (
        <p className="text-muted">לא נמצאו אירועים.</p>
      )}

      {current !== null && current.entries.length > 0 && (
        <>
          <p className="text-small text-muted">
            מוצגים {current.entries.length} אירועים{current.nextCursor === null ? '' : ' · יש עוד'}
          </p>
          <RowsCard label="אירועי האבטחה">
            {current.entries.map((entry) => (
              <Entry key={entry.id} entry={entry} />
            ))}
          </RowsCard>
        </>
      )}

      {moreError !== null && <Alert tone="error">{moreError}</Alert>}

      {current !== null && current.nextCursor !== null && (
        <div className="flex justify-center">
          <Button variant="outline" loading={loadingMore} onClick={() => void loadMore()}>
            טעינת עוד אירועים
          </Button>
        </div>
      )}
    </AdminPage>
  );
};
