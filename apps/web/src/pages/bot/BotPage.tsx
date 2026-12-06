import { useEffect, useRef, useState } from 'react';
import type { ExchangeOutageState } from '@app/shared';
import { PageShell } from '../../dna/shell/PageShell.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { COLUMN_OPENS_FOR_LOAD_ERROR } from '../../dna/system/loadErrorLayout.js';
import { PageLoadError } from '../../dna/system/PageLoadError.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { SeriousNote } from '../../dna/ui/feedback/SeriousNote.js';
import type { HeldOrderView } from '../../api/heldOrdersClient.js';
import { botStateOf, isLinkLost, isStrategyOff } from '../../lib/bots/botState.js';
import { STRATEGY_OFF_NOTE, UNKNOWN_STRATEGY_NAME } from '../../lib/bots/botWords.js';
import {
  CANNOT_SEND_KEY_NOW,
  CANNOT_SEND_NOW,
  OUTAGE_BLOCKS_APPROVAL,
  OUTAGE_BLOCKS_SENDING,
} from '../../lib/bots/heldOrderWords.js';
import { NO_PROPOSAL } from '../../lib/bots/proposalWords.js';
import { CONNECTIVITY_NOTE, MANAGE_YOURSELF } from '../my-bots/botNotes.js';
import { infoNoteOf } from '../my-bots/infoNote.js';
import { NotFoundPage } from '../system/NotFoundPage.js';
import {
  AUTO_LINE,
  BOT_PAGE_TITLE,
  CANNOT_APPROVE_NOW,
  NO_MODE_NOTE,
  REFRESH_FAILED,
  REFRESH_FAILED_AFTER_DECISION,
} from './botPageWords.js';
import { BotExchangeNote } from './BotExchangeNote.js';
import { BotHeader } from './BotHeader.js';
import { HeldOrderCard } from './HeldOrderCard.js';
import { LastDecision } from './LastDecision.js';
import { ModeDialog } from './ModeDialog.js';
import { BotNumbersSection } from './numbers/BotNumbersSection.js';
import { ProposalCard } from './ProposalCard.js';
import { BotTradesSection } from './trades/BotTradesSection.js';
import { useBotPage } from './useBotPage.js';

/**
 * One bot's page (docs/design/data-pages.md, "The bot page"): who the bot is, how it trades, the
 * orders that wait for the person after their exchange did not answer (of a manual bot and of an automatic one), for a manual bot the proposal that
 * waits, what became of the last decision, the numbers of the bot (`BotNumbersSection`) and the list of its orders (`BotTradesSection`), each of which
 * reads its own data. What waits has the page's filled button: sending the order, or approving the proposal. The
 * link "שינוי מצב המסחר" opens the dialog; the page is open to an account that has not accepted the newest documents (seeing, deciding
 * and stopping are never closed to the owner; only turning a bot to automatic is, and the answer says so).
 */
export const BotPage = () => {
  const page = useBotPage();
  const { load } = page;
  const modeFlag = useRef<HTMLSpanElement>(null);
  const decisionLine = useRef<HTMLParagraphElement>(null);
  const keptLine = useRef<HTMLParagraphElement>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  // What the page says when the mode was not as it showed it (another tab changed it): the question closes, and this stays.
  const [staleNote, setStaleNote] = useState<string | null>(null);

  // The focus goes where the change happened, once it is on the page (the dialog's own focus goes back to the link that opened it).
  useEffect(() => {
    if (page.modeFocus > 0) modeFlag.current?.focus();
  }, [page.modeFocus]);
  const { takeDecisionFocus } = page;
  useEffect(() => {
    if (decisionLine.current !== null && takeDecisionFocus()) decisionLine.current.focus();
  }, [load, takeDecisionFocus]);
  const linesShown = page.line?.count ?? 0;
  useEffect(() => {
    if (linesShown > 0) keptLine.current?.focus();
  }, [linesShown]);

  if (page.id === undefined || load.status === 'not-found') return <NotFoundPage />;

  const ready = load.status === 'ready' ? load : null;
  const connection = ready?.connection;
  const state = connection === undefined ? null : botStateOf(connection);
  const strategyOff = connection !== undefined && isStrategyOff(connection);
  const linkLost = connection !== undefined && isLinkLost(connection);
  const heldNote = strategyOff ? STRATEGY_OFF_NOTE : linkLost ? CONNECTIVITY_NOTE : null;
  const infoNote = heldNote === null && connection !== undefined ? infoNoteOf(connection) : null;
  const mode = connection?.mode;
  // The mode the dialog changes to: the other one - and for a bot with no mode, the safe one (manual), from which automatic is a step away.
  const toMode = mode === 'manual' ? 'auto' : 'manual';
  // Why what waits cannot go ahead now: the bot cannot trade, or its exchange is not working (the API refuses then too).
  const outageState = ready?.outage?.state;
  const closedFor = (
    botCannot: string,
    exchangeCannot: Readonly<Record<ExchangeOutageState, string>>,
  ): string | null => {
    if (state !== 'running') return botCannot;
    return outageState === undefined ? null : exchangeCannot[outageState];
  };
  // An order the exchange refused the key for says what to do first while the key is not replaced; every other case is the general words.
  const heldClosedFor = (order: HeldOrderView): string | null =>
    order.reason === 'key_rejected' && state === 'no-link'
      ? CANNOT_SEND_KEY_NOW
      : closedFor(CANNOT_SEND_NOW, OUTAGE_BLOCKS_SENDING);

  return (
    <PageShell title={BOT_PAGE_TITLE}>
      <div className={`flex w-full max-w-3xl flex-col gap-6 pb-8 ${COLUMN_OPENS_FOR_LOAD_ERROR}`}>
        {connection === undefined ? (
          <>
            {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
            <h1 tabIndex={-1} className="font-display text-display outline-none">
              {load.status === 'error' ? UNKNOWN_STRATEGY_NAME : BOT_PAGE_TITLE}
            </h1>
            {load.status === 'loading' && <LoadingState onRefresh={page.retry} />}
            {load.status === 'error' && <PageLoadError error={load.error} onRetry={page.retry} />}
          </>
        ) : (
          <>
            <BotHeader
              ref={modeFlag}
              connection={connection}
              onChangeMode={() => {
                setStaleNote(null);
                setDialogOpen(true);
              }}
            />

            {(heldNote ?? infoNote) !== null && (
              <p className="text-small text-muted">{heldNote ?? infoNote}</p>
            )}
            {state !== 'running' && <SeriousNote>{MANAGE_YOURSELF}</SeriousNote>}
            {page.refreshFailed !== null && (
              <Alert tone="error">
                {page.refreshFailed === 'after-decision'
                  ? REFRESH_FAILED_AFTER_DECISION
                  : REFRESH_FAILED}
              </Alert>
            )}
            {staleNote !== null && <Alert tone="error">{staleNote}</Alert>}

            {ready !== null && ready.outage !== null && (
              <BotExchangeNote
                outage={ready.outage}
                connectionId={connection.id}
                mode={mode}
                running={state === 'running'}
              />
            )}

            {/* The rule of an automatic bot first, so that a card asking for a decision under it reads as the exception. */}
            {mode === 'auto' && <p className="text-muted">{AUTO_LINE}</p>}

            {ready?.held.map((order) => (
              <HeldOrderCard
                key={order.id}
                order={order}
                closedReason={heldClosedFor(order)}
                onDecided={(decision) => page.heldDecided(order.id, decision)}
                onStale={(words) =>
                  void page.cardWentStale(words, (data) =>
                    data.held.some((still) => still.id === order.id),
                  )
                }
                onExchangeSilent={() => void page.readOutage()}
              />
            ))}
            {page.line !== null && (
              <p ref={keptLine} tabIndex={-1} className="outline-none">
                {page.line.words}
              </p>
            )}

            {mode === undefined && <Alert tone="info">{NO_MODE_NOTE}</Alert>}
            {mode === 'manual' &&
              (ready !== null && ready.proposal !== null ? (
                <ProposalCard
                  key={ready.proposal.id}
                  proposal={ready.proposal}
                  closedReason={closedFor(CANNOT_APPROVE_NOW, OUTAGE_BLOCKS_APPROVAL)}
                  onDecided={page.decided}
                  onStale={(words) => {
                    const shownId = ready.proposal?.id;
                    void page.cardWentStale(words, (data) => data.proposal?.id === shownId);
                  }}
                  onExchangeSilent={() => void page.readOutage()}
                />
              ) : (
                <p className="text-muted">{NO_PROPOSAL}</p>
              ))}

            {ready !== null && ready.last !== null && (
              <LastDecision ref={decisionLine} last={ready.last} />
            )}

            {/* The numbers ask for themselves: a decision that waits is on the page whether or not they can be read. Keyed by the bot: another bot never shows the numbers of the one before. */}
            <BotNumbersSection
              key={connection.id}
              connectionId={connection.id}
              running={state === 'running'}
            />

            {/* The orders ask for themselves too. Keyed by the bot AND by the orders that are held for their owner: when the owner decides one, it leaves the card and the list is read again, so its row is not shown as it was while it waited. */}
            <BotTradesSection
              key={`${connection.id}:${(ready?.held ?? []).map((order) => order.id).join(',')}`}
              connectionId={connection.id}
            />

            <ModeDialog
              open={dialogOpen}
              to={toMode}
              connectionId={connection.id}
              botName={connection.bot?.name ?? UNKNOWN_STRATEGY_NAME}
              onClose={() => setDialogOpen(false)}
              onChanged={(changed) => {
                setDialogOpen(false);
                page.modeChanged(changed);
              }}
              onStale={(words) => {
                setDialogOpen(false);
                setStaleNote(words);
                void page.refresh();
              }}
            />
          </>
        )}
      </div>
    </PageShell>
  );
};
