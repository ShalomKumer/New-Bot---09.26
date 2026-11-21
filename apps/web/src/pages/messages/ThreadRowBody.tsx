import type { PersonThreadRow } from '../../api/threadsClient.js';
import { PersonFlag } from '../../dna/conversation/ThreadFlag.js';
import { Moment } from '../../dna/ui/Moment.js';
import { rowFlag, topicTitle, writerName } from './threadDisplay.js';

/**
 * What a row of the list holds (docs/design/support-thread.md): the topic and the time of the last message, who wrote it and its whole
 * text on one line (cut by the width - the first line alone was only a greeting), and the state in words and an icon. Spans only: it
 * is the inside of a button on a wide screen and of a link on a phone, and neither holds a heading or a list.
 */
export const ThreadRowBody = ({ row }: { readonly row: PersonThreadRow }) => (
  <>
    <span className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1">
      <span className="font-semibold leading-snug">{topicTitle(row.topic)}</span>
      <span className="text-small text-muted">
        <Moment iso={row.lastAt} />
      </span>
    </span>
    <span className="max-w-full truncate text-small text-muted">
      {writerName(row.lastBy)}: {row.last}
    </span>
    <span className="flex flex-wrap gap-1.5">
      <PersonFlag flag={rowFlag(row)} />
    </span>
  </>
);
