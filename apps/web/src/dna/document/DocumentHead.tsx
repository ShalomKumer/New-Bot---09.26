import { Alert } from '../ui/feedback/Alert.js';
import { SeriousNote } from '../ui/feedback/SeriousNote.js';
import { DraftText } from './DraftText.js';

export interface DocumentHeadProps {
  readonly title: string;
  /** The date of the text, as a calendar date for a machine (`2026-10-10`) and in words for a person. */
  readonly published: { readonly dateTime: string; readonly label: string };
  /** What is said above the document while its text is a draft; `null` once a lawyer's text has replaced it. */
  readonly notice: string | null;
  readonly summary: string;
  /** The summary as a serious note (the risk disclosure: a bordered note in ink with a warning icon) or as plain words. */
  readonly summaryTone?: 'plain' | 'serious';
  /** Whether the document has a blank to fill, so the line that explains the mark is shown only where it is needed. */
  readonly hasBlank: boolean;
}

/**
 * The head of a document (docs/design/legal.md, round 1): the title in the display face, the date of the text, the draft notice
 * with the line that explains the butter mark where there is one, and the summary. The title is the page's one heading, and it is
 * focusable for the route's focus. There is no character and no sticker here: a page of law is in the site's colours, type and
 * shapes only (rule 1 of that document).
 */
export const DocumentHead = ({
  title,
  published,
  notice,
  summary,
  summaryTone = 'plain',
  hasBlank,
}: DocumentHeadProps) => {
  const marked = notice !== null;

  return (
    <div className="flex max-w-3xl flex-col gap-4 pb-8">
      <h1 tabIndex={-1} className="font-display text-display outline-none">
        {title}
      </h1>
      <p className="text-small text-muted">
        נוסח מיום <time dateTime={published.dateTime}>{published.label}</time>
      </p>
      {notice !== null && (
        <Alert tone="info">
          <p>{notice}</p>
          {hasBlank && <p className="mt-1">פרטים שעוד חסרים מסומנים בצהוב ובסוגריים מרובעים.</p>}
        </Alert>
      )}
      {summaryTone === 'serious' ? (
        <SeriousNote>
          <DraftText text={summary} marked={marked} />
        </SeriousNote>
      ) : (
        <p className="text-lead leading-(--lh-read)">
          <DraftText text={summary} marked={marked} />
        </p>
      )}
    </div>
  );
};
