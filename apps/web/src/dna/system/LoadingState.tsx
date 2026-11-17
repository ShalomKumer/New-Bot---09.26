import { useAfter } from '../../hooks/useAfter.js';
import { LOADING_LONG_MS } from '../../lib/loadTiming.js';
import { reloadPage } from '../../lib/reloadPage.js';
import { Loader2Icon } from '../icons/icons.js';
import { TextButton } from '../ui/buttons/TextButton.js';
import {
  LONG_LOAD_TEXT,
  LOADING_WORD,
  REFRESH_LABEL,
  loadingAnnouncement,
} from './loadingWords.js';

export interface LoadingStateProps {
  /**
   * What the refresh does once the load has taken long. By default the whole page is loaded again, which also drops what the person has
   * typed elsewhere on it: a page with a form passes a reload of its own data instead.
   */
  readonly onRefresh?: () => void;
}

/**
 * What a page shows while it waits for its data: the turning icon and the word, and no character (these are the pages of money and of
 * the operator, docs/design/system-pages.md, round 2). After eight seconds it says so and offers a refresh, because a load that never
 * ends and never says so is a trap.
 *
 * The status region is on the page before its words are: a screen reader announces a change in a region, and often says nothing for
 * one that arrives with its text. What is seen is hidden from assistive technology so that the words are read once, from the region.
 */
export const LoadingState = ({ onRefresh = reloadPage }: LoadingStateProps) => {
  const announceable = useAfter(0);
  const slow = useAfter(LOADING_LONG_MS);

  return (
    <div className="flex flex-col items-center gap-3 py-10 text-muted">
      <div role="status" className="sr-only">
        {announceable ? loadingAnnouncement(slow) : ''}
      </div>
      <div aria-hidden="true" className="flex items-center gap-2.5">
        <Loader2Icon className="size-6 animate-spin" />
        <span className="text-small">{LOADING_WORD}</span>
      </div>
      {slow && (
        <>
          <p aria-hidden="true" className="text-small">
            {LONG_LOAD_TEXT}
          </p>
          <TextButton onClick={onRefresh}>{REFRESH_LABEL}</TextButton>
        </>
      )}
    </div>
  );
};
