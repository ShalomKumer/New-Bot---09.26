import { AdminPage } from '../../../dna/admin/AdminPage.js';
import { RecordNote } from '../../../dna/admin/RecordNote.js';
import { RowsCard } from '../../../dna/lists/RowsCard.js';
import { SplitView } from '../../../dna/lists/SplitView.js';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { Button } from '../../../dna/ui/buttons/Button.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { useKeepFocusAcrossSwitch } from '../../../hooks/useKeepFocusAcrossSwitch.js';
import { useListSelection } from '../../../hooks/useListSelection.js';
import { useWideScreen } from '../../../hooks/useWideScreen.js';
import { UserPanel } from './UserPanel.js';
import { PEOPLE_PANEL_ID, UserPickRow } from './UserPickRow.js';
import { UserRow } from './UserRow.js';
import { UsersSearchCard } from './UsersSearchCard.js';
import { useAdminUsersPage } from './useAdminUsersPage.js';

/**
 * The operator's list of the people who have an account (docs/design/admin.md, round 1, layout 5): a search on a clean card, and the
 * people newest first. On a wide screen the rows are buttons and the chosen person's summary is a panel beside them; on a phone a row is
 * a link to the person's page. The panel shows only what the list already holds, so choosing a row is not a recorded look.
 */
export const AdminUsersPage = () => {
  const { formRef, draft, setDraft, qError, current, loadingMore, moreError, submit, loadMore } =
    useAdminUsersPage();
  const wide = useWideScreen();
  const announce = useAnnounce();
  const users = current?.users ?? [];
  const { selectedId, select } = useListSelection(users.map((user) => user.id));
  // The same person has a row (a button) on a wide screen and a link on a phone, with the same id; the panel holds no id of its own, so a
  // control in it stands for the person it shows.
  const keepFocus = useKeepFocusAcrossSwitch(wide, (element) =>
    element.closest('#' + PEOPLE_PANEL_ID) !== null && selectedId !== null
      ? `user-${selectedId}`
      : (element.closest<HTMLElement>('[id^="user-"]')?.id ?? null),
  );
  const selected = users.find((user) => user.id === selectedId);

  return (
    <AdminPage title="משתמשים">
      <UsersSearchCard
        formRef={formRef}
        draft={draft}
        setDraft={setDraft}
        qError={qError}
        submit={submit}
      />

      <RecordNote>
        כל צפייה בדף הזה ובפרטי משתמש נרשמת ביומן האבטחה. הטקסט שמוקלד בחיפוש לא נרשם שם, ולא מופיע
        בכתובת הדף.
      </RecordNote>

      {current === null && <LoadingState />}

      {current !== null && current.error !== null && <Alert tone="error">{current.error}</Alert>}

      {current !== null && current.error === null && users.length === 0 && (
        <p className="text-muted">לא נמצאו משתמשים.</p>
      )}

      {current !== null && users.length > 0 && (
        <>
          <p className="text-small text-muted">
            מוצגים {users.length} משתמשים{current.nextCursor === null ? '' : ' · יש עוד'}
          </p>
          <div {...keepFocus}>
            <SplitView
              wide={wide}
              list={
                <RowsCard label="המשתמשים">
                  {users.map((user) =>
                    wide ? (
                      <UserPickRow
                        key={user.id}
                        user={user}
                        selected={user.id === selectedId}
                        onPick={() => {
                          select(user.id);
                          announce(`נבחר: ${user.email}`);
                        }}
                      />
                    ) : (
                      <UserRow key={user.id} user={user} />
                    ),
                  )}
                </RowsCard>
              }
              panel={selected === undefined ? null : <UserPanel user={selected} />}
            />
          </div>
        </>
      )}

      {moreError !== null && <Alert tone="error">{moreError}</Alert>}

      {current !== null && current.nextCursor !== null && (
        <div className="flex justify-center">
          <Button variant="outline" loading={loadingMore} onClick={() => void loadMore()}>
            טעינת עוד משתמשים
          </Button>
        </div>
      )}
    </AdminPage>
  );
};
