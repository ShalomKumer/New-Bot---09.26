import { Link } from 'react-router';
import type { Connection } from '../../../api/botsClient.js';
import { AlertTriangleIcon } from '../../../dna/icons/icons.js';
import { buttonClassName, textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { HOME_PENDING_LINK, HOME_PENDING_NOTICE } from '../../../home/content.js';
import { manageLabel, PANEL_BOTS_HEADING, PANEL_MANAGE } from '../../../home/panelContent.js';
import { isLinkLost, isStrategyOff, strategyCameBack } from '../../../lib/bots/botState.js';
import {
  LOST_LINK_SUMMARY,
  STRATEGY_BACK_SUMMARY,
  STRATEGY_OFF_NOTE,
  UNKNOWN_STRATEGY_NAME,
} from '../../../lib/bots/botWords.js';

export interface PanelNotesProps {
  /** Documents to accept: the note does not depend on the bots, so it shows even before they have loaded. */
  readonly documentsPending: boolean;
  /** The person's bots, or `null` while they load or when they could not be loaded: the notes that come from them wait, never "no problems". */
  readonly connections: readonly Connection[] | null;
}

/**
 * What needs attention, above the statistics (docs/design/home.md, "The control panel"): the documents waiting, with the one orange
 * button that has no other place; a note for each strategy an admin switched off, naming its bot; one note when a link to a
 * sub-account is lost; one when a strategy came back and its bots stay off. A problem is the plain alert with a warning icon, never
 * only a colour. Nothing here is a switch.
 *
 * The notes that come from the bots arrive after the page has loaded, above the place a screen reader may already have read past, so
 * they are said by ONE polite region that is on the page from the first render, before its words (a screen reader announces a change
 * in a region, and often says nothing for a region that arrives with its text). The notes inside it are not regions of their own, so
 * each is said once. The negative margin of the empty region takes back the gap the page leaves after it, so an empty region leaves no
 * hole.
 */
export const PanelNotes = ({ documentsPending, connections }: PanelNotesProps) => {
  const switchedOff = connections?.filter(isStrategyOff) ?? [];
  const lostLink = connections?.some(isLinkLost) ?? false;
  const cameBack = connections?.some(strategyCameBack) ?? false;

  return (
    <>
      {documentsPending && (
        <Alert tone="info">
          <div className="flex flex-col items-start gap-2">
            <p>{HOME_PENDING_NOTICE}</p>
            <Link to="/legal/accept" className={buttonClassName('primary', 'mt-1 px-7')}>
              {HOME_PENDING_LINK}
            </Link>
          </div>
        </Alert>
      )}
      <div role="status" className="flex flex-col gap-2.5 empty:-mb-6">
        {switchedOff.map((connection) => {
          const name = connection.bot?.name ?? UNKNOWN_STRATEGY_NAME;

          return (
            <Alert key={connection.id} tone="error" silent icon={AlertTriangleIcon}>
              <div>
                <p>
                  <span className="font-semibold">{name}</span>. {STRATEGY_OFF_NOTE}
                </p>
                <Link
                  to="/bots"
                  aria-label={manageLabel(name)}
                  className={textActionClassName('link', '-ms-2.5')}
                >
                  {PANEL_MANAGE}
                </Link>
              </div>
            </Alert>
          );
        })}
        {lostLink && (
          <Alert tone="error" silent icon={AlertTriangleIcon}>
            <div>
              <p>{LOST_LINK_SUMMARY}</p>
              <Link to="/bots" className={textActionClassName('link', '-ms-2.5')}>
                {PANEL_BOTS_HEADING}
              </Link>
            </div>
          </Alert>
        )}
        {cameBack && (
          <Alert tone="info" silent>
            <div>
              <p>{STRATEGY_BACK_SUMMARY}</p>
              <Link to="/bots" className={textActionClassName('link', '-ms-2.5')}>
                {PANEL_BOTS_HEADING}
              </Link>
            </div>
          </Alert>
        )}
      </div>
    </>
  );
};
