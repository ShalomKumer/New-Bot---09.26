import { EMPTY_TABLE_NOTE, TABLE_HEADS } from '../../../home/panelContent.js';
import { StartLink } from './StartLink.js';

const HEADS = [
  TABLE_HEADS.bot,
  TABLE_HEADS.state,
  TABLE_HEADS.balance,
  TABLE_HEADS.position,
  TABLE_HEADS.result,
  TABLE_HEADS.trades,
] as const;

/**
 * A person with no bots yet: the frame of the table of the bots - its heads, from 720 px - with a note under them that says what will be listed
 * and the outlined button to the strategies (the orange one is by the greeting: one filled button for a screen). While documents wait the strategies
 * are closed (`RequireVerified`), so there is no button here and the documents' note is the way forward. The heads are a drawing, not a table: an
 * empty table would announce columns with nothing in them, and a screen reader hears only the note.
 */
export const EmptyBots = ({ documentsPending }: { readonly documentsPending: boolean }) => (
  <div className="overflow-hidden rounded-card border border-line bg-surface shadow-(--sh-card)">
    <div
      aria-hidden="true"
      className="hidden border-b border-line bg-surface-2 min-[720px]:grid min-[720px]:grid-cols-6"
    >
      {HEADS.map((word) => (
        <span key={word} className="px-3 py-3 text-start text-small font-semibold text-muted">
          {word}
        </span>
      ))}
    </div>
    <div className="flex flex-col items-center gap-3 px-6 py-9 text-center">
      <p className="max-w-md text-muted">{EMPTY_TABLE_NOTE}</p>
      {!documentsPending && <StartLink variant="outline" />}
    </div>
  </div>
);
