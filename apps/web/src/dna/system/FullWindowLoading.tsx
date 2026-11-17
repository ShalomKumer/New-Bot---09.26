import { useRef } from 'react';
import { useAfter } from '../../hooks/useAfter.js';
import { LOADING_FLASH_MS, LOADING_LONG_MS } from '../../lib/loadTiming.js';
import { reloadPage } from '../../lib/reloadPage.js';
import { OrPeek } from '../character/OrPeek.js';
import { DnaRoot } from '../DnaRoot.js';
import { Loader2Icon } from '../icons/icons.js';
import { Button } from '../ui/buttons/Button.js';
import { Card } from '../ui/surfaces/Card.js';
import {
  LONG_LOAD_TEXT,
  LOADING_WORD,
  REFRESH_LABEL,
  loadingAnnouncement,
} from './loadingWords.js';

export interface FullWindowLoadingProps {
  /** What the refresh does once the check has taken long; the page is loaded again by default. */
  readonly onRefresh?: () => void;
}

/**
 * The screen of the session check, before it is known who is signed in (docs/design/system-pages.md, round 2): nothing for the first
 * 400 ms, so a quick check does not flash a screen; then Or, thinking, over a small card with the icon and the word. After eight
 * seconds the card says so and offers a refresh, in the secondary button (the orange is for a step the person takes).
 *
 * The page is the new look's own ground and has no header, because nothing is known yet about who is looking. The status region is
 * there from the first frame, empty, and the words come into it when the card does (a region announces a change, not its first text).
 */
export const FullWindowLoading = ({ onRefresh = reloadPage }: FullWindowLoadingProps) => {
  const card = useRef<HTMLDivElement>(null);
  const shown = useAfter(LOADING_FLASH_MS);
  const slow = useAfter(LOADING_LONG_MS);

  return (
    <DnaRoot className="flex min-h-dvh items-center justify-center bg-bg px-4 text-ink">
      <div role="status" className="sr-only">
        {shown ? loadingAnnouncement(slow) : ''}
      </div>
      {shown && (
        <Card
          ref={card}
          className="relative mt-[168px] w-full max-w-xs items-center text-center min-[480px]:mt-[202px]"
        >
          <OrPeek scope={card} mood="thinking" />
          <div aria-hidden="true" className="flex items-center gap-2.5 text-muted">
            <Loader2Icon className="size-6 animate-spin" />
            <span className="text-body">{LOADING_WORD}</span>
          </div>
          {slow && (
            <>
              <p aria-hidden="true" className="text-small text-muted">
                {LONG_LOAD_TEXT}
              </p>
              <Button variant="outline" onClick={onRefresh}>
                {REFRESH_LABEL}
              </Button>
            </>
          )}
        </Card>
      )}
    </DnaRoot>
  );
};
