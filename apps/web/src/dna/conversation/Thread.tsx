import type { ThreadEntry } from '../../api/threadsClient.js';
import { PlainText } from '../admin/PlainText.js';
import { Moment } from '../ui/Moment.js';

export interface ThreadProps {
  /** The messages in the order they were written, the first one being the person's own. */
  readonly entries: readonly ThreadEntry[];
  /** What each writer is called: always words, never a side or a colour alone. The support is "התמיכה" and never a name. */
  readonly names: { readonly person: string; readonly support: string };
  /** What the list is, for a screen reader. */
  readonly label: string;
}

/**
 * A conversation as an ordered list, the same on both sides (docs/design/support-thread.md, rule 22): hairlines between the messages, the
 * writer in words with the time, and the support's messages with the brand edge at their start - a second sign, never the only one. The
 * text is plain text: never markup and never turned into links.
 */
export const Thread = ({ entries, names, label }: ThreadProps) => (
  <ol role="list" aria-label={label} className="flex flex-col">
    {entries.map((entry, index) => {
      const support = entry.by === 'support';
      return (
        // The messages are append-only and in a fixed order: the position is the identity.
        <li
          key={`${entry.at}-${index}`}
          className={`flex flex-col gap-1.5 border-t border-line py-4 first:border-t-0 first:pt-1 ${
            support ? 'border-s-4 border-s-brand ps-3.5' : ''
          }`}
        >
          <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-small">
            <b className="font-semibold">{support ? names.support : names.person}</b>
            <span className="text-caption text-muted">
              <Moment iso={entry.at} />
            </span>
          </p>
          <PlainText text={entry.text} />
        </li>
      );
    })}
  </ol>
);
