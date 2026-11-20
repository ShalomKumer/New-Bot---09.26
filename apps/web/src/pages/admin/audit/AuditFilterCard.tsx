import { auditActionSchema, auditOutcomeSchema } from '@app/shared';
import { Button } from '../../../dna/ui/buttons/Button.js';
import { TextButton } from '../../../dna/ui/buttons/TextButton.js';
import { Input } from '../../../dna/ui/fields/Input.js';
import { Select } from '../../../dna/ui/fields/Select.js';
import { Card } from '../../../dna/ui/surfaces/Card.js';
import { ACTION_GROUPS, AUDIT_ACTION_LABELS, OUTCOME_LABELS } from './display.js';
import { NO_FILTERS, hasFilters } from './auditFilters.js';
import type { useAdminAuditPage } from './useAdminAuditPage.js';

type AuditPage = ReturnType<typeof useAdminAuditPage>;

export type AuditFilterCardProps = Pick<
  AuditPage,
  'formRef' | 'draft' | 'setDraft' | 'rangeError' | 'setRangeError' | 'submit' | 'goTo' | 'applied'
>;

/**
 * The filter of the security log, on a clean card: the action by area and the result, the range of days, "סינון" (the one filled
 * button of the page) and, when anything is set, "ניקוי כל הסינונים" as a text button. The days are the system's date fields; only the
 * closed field is styled.
 */
export const AuditFilterCard = ({
  formRef,
  draft,
  setDraft,
  rangeError,
  setRangeError,
  submit,
  goTo,
  applied,
}: AuditFilterCardProps) => (
  <Card>
    <form
      ref={formRef}
      role="search"
      aria-label="סינון יומן האבטחה"
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-(--sp-field)"
    >
      <div className="grid gap-(--sp-field) sm:grid-cols-2">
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
      <fieldset className="m-0 grid min-w-0 gap-(--sp-field) border-0 p-0 sm:grid-cols-2">
        <legend className="mb-1.5 p-0 text-label font-medium">טווח תאריכים</legend>
        <Input
          label="מתאריך"
          type="date"
          dir="ltr"
          max="9999-12-31"
          value={draft.from}
          onChange={(event) => setDraft({ ...draft, from: event.target.value })}
        />
        <Input
          label="עד תאריך (כולל)"
          type="date"
          dir="ltr"
          max="9999-12-31"
          value={draft.to}
          error={rangeError ?? undefined}
          onChange={(event) => {
            setRangeError(null);
            setDraft({ ...draft, to: event.target.value });
          }}
        />
      </fieldset>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        <Button type="submit">סינון</Button>
        {(hasFilters(applied) || hasFilters(draft)) && (
          <TextButton onClick={() => goTo(NO_FILTERS)}>ניקוי כל הסינונים</TextButton>
        )}
      </div>
    </form>
  </Card>
);
