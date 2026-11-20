import type { FormEvent, Ref } from 'react';
import { legalStandingSchema, userStatusSchema } from '@app/shared';
import { Button } from '../../../dna/ui/buttons/Button.js';
import { Input } from '../../../dna/ui/fields/Input.js';
import { Select } from '../../../dna/ui/fields/Select.js';
import { Card } from '../../../dna/ui/surfaces/Card.js';
import { LEGAL_STANDING_LABELS, USER_STATUS_LABELS } from './display.js';
import type { Filters } from './userFilters.js';

export interface UsersSearchCardProps {
  readonly formRef: Ref<HTMLFormElement>;
  readonly draft: Filters;
  readonly setDraft: (next: Filters) => void;
  /** What is wrong with the typed search, under its field. */
  readonly qError: string | undefined;
  readonly submit: (event: FormEvent) => void;
}

/**
 * The search of the people list, on a clean card: the start of an address or an id, the account's state, the documents' state, and
 * "חיפוש" - the one filled button of the screen. The state and the documents live in the address; what was typed does not.
 */
export const UsersSearchCard = ({
  formRef,
  draft,
  setDraft,
  qError,
  submit,
}: UsersSearchCardProps) => (
  <Card>
    <form
      ref={formRef}
      role="search"
      aria-label="חיפוש משתמשים"
      onSubmit={submit}
      className="flex flex-col gap-(--sp-field)"
    >
      <Input
        label="חיפוש לפי תחילת אימייל או מזהה"
        type="text"
        dir="ltr"
        autoComplete="off"
        spellCheck={false}
        value={draft.q}
        error={qError}
        onChange={(event) => setDraft({ ...draft, q: event.target.value })}
      />
      <div className="flex flex-col gap-(--sp-field) sm:flex-row sm:items-start">
        <div className="min-w-0 sm:flex-1">
          <Select
            label="מצב החשבון"
            value={draft.status}
            onChange={(event) => {
              const parsed = userStatusSchema.safeParse(event.target.value);
              setDraft({ ...draft, status: parsed.success ? parsed.data : '' });
            }}
          >
            <option value="">הכול</option>
            {userStatusSchema.options.map((status) => (
              <option key={status} value={status}>
                {USER_STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0 sm:flex-1">
          <Select
            label="מצב המסמכים"
            value={draft.legal}
            onChange={(event) => {
              const parsed = legalStandingSchema.safeParse(event.target.value);
              setDraft({ ...draft, legal: parsed.success ? parsed.data : '' });
            }}
          >
            <option value="">הכול</option>
            {legalStandingSchema.options.map((standing) => (
              <option key={standing} value={standing}>
                {LEGAL_STANDING_LABELS[standing]}
              </option>
            ))}
          </Select>
        </div>
        {/* The label's height above the select is about 28 px: the button lines up with the fields, not with their labels. */}
        <Button type="submit" className="w-full sm:mt-7 sm:w-auto sm:min-w-35">
          חיפוש
        </Button>
      </div>
    </form>
  </Card>
);
