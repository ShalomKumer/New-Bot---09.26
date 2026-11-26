import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Connection } from '../../../api/botsClient.js';
import { useWaitingDecisions } from '../../../contexts/WaitingDecisionsContext.js';
import { AlertCircleIcon, AlertTriangleIcon } from '../../../dna/icons/icons.js';
import { buttonClassName, textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { useOutages } from '../../../hooks/useOutages.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { HOME_PENDING_LINK, HOME_PENDING_NOTICE } from '../../../home/content.js';
import {
  heldNote,
  manageLabel,
  PANEL_MANAGE,
  PANEL_TO_BOTS,
  waitingNote,
} from '../../../home/panelContent.js';
import { isLinkLost, isStrategyOff, strategyCameBack } from '../../../lib/bots/botState.js';
import {
  LOST_LINK_SUMMARY,
  STRATEGY_BACK_SUMMARY,
  STRATEGY_OFF_NOTE,
  UNKNOWN_STRATEGY_NAME,
} from '../../../lib/bots/botWords.js';
import { GroupedOffNote } from './GroupedOffNote.js';
import { OutageNote } from './OutageNote.js';
import { GROUPED_FROM, summarizeOffStrategies } from './offStrategies.js';
import { EMPTY_REGION_TAKES_ITS_GAP_BACK } from './panelLayout.js';

export interface PanelNotesProps {
  /** Documents to accept: the note does not depend on the bots, so it shows even before they have loaded. */
  readonly documentsPending: boolean;
  /** The person's bots, or `null` while they load or when they could not be loaded: the notes that come from them wait, never "no problems". */
  readonly connections: readonly Connection[] | null;
}

interface NoteWithLinkProps {
  readonly children: ReactNode;
  /** The visible words of the link to the bots page. */
  readonly linkLabel: string;
  /** What the link is called when its visible word is not enough (it names the bot); the visible word is inside it. */
  readonly linkName?: string;
  /** Where the link goes: the bots page, unless the note is about one bot's page. */
  readonly to?: string;
}

/**
 * The words of a note and the quiet link under them. The link is a child of a plain block, not of a flex column: the base class of a text
 * action centres itself in a flex column, and the link then sat in the middle of the note (found in the browser walk). The negative start
 * margin takes back the link's own padding, so its words line up with the sentence above.
 */
const NoteWithLink = ({ children, linkLabel, linkName, to = '/bots' }: NoteWithLinkProps) => (
  <div>
    <p className="text-pretty">{children}</p>
    <Link
      to={to}
      {...(linkName === undefined ? {} : { 'aria-label': linkName })}
      className={textActionClassName('link', '-ms-2.5')}
    >
      {linkLabel}
    </Link>
  </div>
);

/**
 * What needs attention, above the statistics (docs/design/home.md, "The control panel"): the documents waiting, with the one orange
 * button that has no other place; what waits for a decision (proposals, and orders held after their exchange did not answer, which are two
 * notes because only a proposal expires); an exchange of the person's bots that is not working; a note for a strategy an admin switched off, naming its bot (from two bots on, ONE note for all of
 * them, with the names and one link: decided 2026-11-22, `offStrategies.ts`); one note when a link to a sub-account is lost; one when
 * a strategy came back and its bots stay off. A problem is the plain alert with a warning icon, never only a colour. Nothing here is
 * a switch.
 *
 * The notes that come from the bots arrive after the page has loaded, above the place a screen reader may already have read past, so
 * they are said by ONE polite region that is on the page from the first render, before its words (a screen reader announces a change
 * in a region, and often says nothing for a region that arrives with its text). The notes inside it are not regions of their own, so
 * each is said once. The empty region takes back the gap the column leaves after it (`panelLayout.ts`), so it leaves no hole.
 */
export const PanelNotes = ({ documentsPending, connections }: PanelNotesProps) => {
  const { proposalCount: waiting, proposalBotIds, heldCount, heldBotIds } = useWaitingDecisions();
  const outages = useOutages();
  const onlyWaiting = waiting === 1 ? [...proposalBotIds][0] : undefined;
  // Several orders of one bot still lead straight to its page.
  const onlyHeld = heldBotIds.size === 1 ? [...heldBotIds][0] : undefined;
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
      <div role="status" className={`flex flex-col gap-2.5 ${EMPTY_REGION_TAKES_ITS_GAP_BACK}`}>
        {/* What waits for a decision is where the person already is, in words and not only a number (rule 27 of docs/design/data-pages.md). */}
        {waiting > 0 && (
          <Alert tone="info" silent icon={AlertCircleIcon}>
            <NoteWithLink
              linkLabel={PANEL_TO_BOTS}
              {...(onlyWaiting === undefined ? {} : { to: `/bots/${onlyWaiting}` })}
            >
              {waitingNote(waiting)}
            </NoteWithLink>
          </Alert>
        )}
        {heldCount > 0 && (
          <Alert tone="info" silent icon={AlertCircleIcon}>
            <NoteWithLink
              linkLabel={PANEL_TO_BOTS}
              {...(onlyHeld === undefined ? {} : { to: `/bots/${onlyHeld}` })}
            >
              {heldNote(heldCount)}
            </NoteWithLink>
          </Alert>
        )}
        {outages.map((outage) => (
          <Alert
            key={`${outage.exchange}-${outage.network}`}
            tone="info"
            silent
            icon={AlertTriangleIcon}
          >
            <NoteWithLink
              linkLabel={PANEL_TO_BOTS}
              {...(outage.connectionIds.length === 1
                ? { to: `/bots/${outage.connectionIds[0]}` }
                : {})}
            >
              <OutageNote outage={outage} />
            </NoteWithLink>
          </Alert>
        ))}
        {switchedOff.length >= GROUPED_FROM ? (
          <Alert tone="error" silent icon={AlertTriangleIcon}>
            <NoteWithLink linkLabel={PANEL_TO_BOTS}>
              <GroupedOffNote summary={summarizeOffStrategies(switchedOff)} />
            </NoteWithLink>
          </Alert>
        ) : (
          switchedOff.map((connection) => {
            const name = connection.bot?.name ?? UNKNOWN_STRATEGY_NAME;

            return (
              <Alert key={connection.id} tone="error" silent icon={AlertTriangleIcon}>
                <NoteWithLink linkLabel={PANEL_MANAGE} linkName={manageLabel(name)}>
                  <span className="font-semibold">{name}</span>. {STRATEGY_OFF_NOTE}
                </NoteWithLink>
              </Alert>
            );
          })
        )}
        {lostLink && (
          <Alert tone="error" silent icon={AlertTriangleIcon}>
            <NoteWithLink linkLabel={PANEL_TO_BOTS}>{LOST_LINK_SUMMARY}</NoteWithLink>
          </Alert>
        )}
        {cameBack && (
          <Alert tone="info" silent>
            <NoteWithLink linkLabel={PANEL_TO_BOTS}>{STRATEGY_BACK_SUMMARY}</NoteWithLink>
          </Alert>
        )}
      </div>
    </>
  );
};
