import { auditActionSchema, auditOutcomeSchema } from '@app/shared';
import { Alert } from '../../../components/ui/Alert.js';
import { Button } from '../../../components/ui/Button.js';
import { Input } from '../../../components/ui/Input.js';
import { Layout } from '../../../components/layout/Layout.js';
import { LoadingState } from '../../../components/ui/LoadingState.js';
import { Select } from '../../../components/ui/Select.js';
import { TextButton } from '../../../components/ui/TextButton.js';
import { ACTION_GROUPS, AUDIT_ACTION_LABELS, OUTCOME_LABELS } from './display.js';
import { NO_FILTERS, hasFilters } from './auditFilters.js';
import { useAdminAuditPage } from './useAdminAuditPage.js';
import { Entry } from './Entry.js';
import { PersonFilter } from './PersonFilter.js';

/** The operator's security log: a filter form, and the entries newest first, fifty a page. */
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
    <Layout title="יומן אבטחה" maxWidth="lg">
      <form
        ref={formRef}
        role="search"
        aria-label="סינון יומן האבטחה"
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="פעולה"
            value={draft.action}
            onChange={(event) => {
              const parsed = auditActionSchema.safeParse(event.target.value);
              setDraft({ ...draft, action: parsed.success ? parsed.data : '' });
            }}
          >
            <option value="">כל הפעולות</option>
            {ACTION_GROUPS.map((group) => (
              <optgroup key={group.area} label={group.label}>
                {group.actions.map((action) => (
                  <option key={action} value={action}>
                    {AUDIT_ACTION_LABELS[action]}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
          <Select
            label="תוצאה"
            value={draft.outcome}
            onChange={(event) => {
              const parsed = auditOutcomeSchema.safeParse(event.target.value);
              setDraft({ ...draft, outcome: parsed.success ? parsed.data : '' });
            }}
          >
            <option value="">הכול</option>
            <option value="failure">{OUTCOME_LABELS.failure}</option>
            <option value="success">{OUTCOME_LABELS.success}</option>
          </Select>
        </div>
        <fieldset className="m-0 grid min-w-0 gap-4 border-0 p-0 sm:grid-cols-2">
          <legend className="mb-1.5 p-0 text-sm font-medium">טווח תאריכים</legend>
          <Input
            label="מתאריך"
            type="date"
            max="9999-12-31"
            value={draft.from}
            onChange={(event) => setDraft({ ...draft, from: event.target.value })}
          />
          <Input
            label="עד תאריך (כולל)"
            type="date"
            max="9999-12-31"
            value={draft.to}
            error={rangeError ?? undefined}
            onChange={(event) => {
              setRangeError(null);
              setDraft({ ...draft, to: event.target.value });
            }}
          />
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">סינון</Button>
          {(hasFilters(applied) || hasFilters(draft)) && (
            <TextButton onClick={() => goTo(NO_FILTERS)}>ניקוי כל הסינונים</TextButton>
          )}
        </div>
      </form>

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

      <p className="text-sm text-ink-muted">
        כל צפייה ביומן נרשמת ביומן עצמו. התאריכים לפי השעון של המכשיר הזה.
      </p>

      {current === null && <LoadingState />}

      {current !== null && current.error !== null && <Alert tone="error">{current.error}</Alert>}

      {current !== null && current.error === null && current.entries.length === 0 && (
        <p className="text-ink-muted">לא נמצאו אירועים.</p>
      )}

      {current !== null && current.entries.length > 0 && (
        <>
          <p className="text-sm text-ink-muted">
            מוצגים {current.entries.length} אירועים{current.nextCursor === null ? '' : ' · יש עוד'}
          </p>
          <ul role="list" className="flex flex-col gap-3">
            {current.entries.map((entry) => (
              <Entry key={entry.id} entry={entry} />
            ))}
          </ul>
        </>
      )}

      {moreError !== null && <Alert tone="error">{moreError}</Alert>}

      {current !== null && current.nextCursor !== null && (
        <div className="flex justify-center">
          <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>
            טעינת עוד אירועים
          </Button>
        </div>
      )}
    </Layout>
  );
};
