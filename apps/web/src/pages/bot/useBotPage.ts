import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import type { Connection } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import type { LastProposalView, ProposalView } from '../../api/proposalsClient.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useProposalsClient } from '../../contexts/ProposalsClientContext.js';
import { useWaitingDecisions } from '../../contexts/WaitingDecisionsContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { MODE_CHANGED_ANNOUNCEMENT } from '../../lib/bots/modeWords.js';
import { APPROVED_ANNOUNCEMENT, SKIPPED_ANNOUNCEMENT } from './botPageWords.js';
import type { Decision } from './useProposalCard.js';

/** What the page holds once it has loaded: the bot, the proposal that waits for it (at most one), and its last decision of the past day. */
export interface BotData {
  readonly connection: Connection;
  readonly proposal: ProposalView | null;
  readonly last: LastProposalView | null;
}

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'not-found' }
  | { readonly status: 'error'; readonly error: unknown }
  | ({ readonly status: 'ready' } & BotData);

/**
 * The data and the actions of the bot's page: the bot, its waiting proposal and its last decision, asked for together when the page
 * arrives and again on a retry. After a decision the page reads the proposal and the last decision again (what the order of an approval
 * became is the answer to "did it work?"), and tells the bar's sign to ask again too. After a decision or a mode change the focus goes to
 * the place the change happened - the line of the last decision, the mode's flag - because the control that was pressed has gone or is the
 * wrong place to land (a counter says when, so the same place can take the focus twice).
 */
export const useBotPage = () => {
  const { id } = useParams<{ id: string }>();
  const bots = useBotsClient();
  const proposals = useProposalsClient();
  const waitingSign = useWaitingDecisions();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const announce = useAnnounce();

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [modeFocus, setModeFocus] = useState(0);
  // The focus after a decision goes to the line of the last decision ONCE, when it is on the page: a flag read by the page, never a counter
  // that stays above zero (a later read of the page would take the focus back from wherever the person has gone).
  const wantsDecisionFocus = useRef(false);
  const latest = useRef(0);

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;

    Promise.all([bots.getConnection(id), proposals.listWaiting(id), proposals.last(id)])
      .then(([connection, waiting, last]) => {
        if (cancelled) return;
        setLoad({ status: 'ready', connection, proposal: waiting[0] ?? null, last });
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        if (error instanceof ApiError && error.status === 404) {
          setLoad({ status: 'not-found' });
          return;
        }
        setLoad({ status: 'error', error });
      });

    return () => {
      cancelled = true;
    };
  }, [id, bots, proposals, redirectOnUnverified, attempt]);

  /** Loads again, from the loading state. */
  const retry = () => {
    setLoad({ status: 'loading' });
    setAttempt((count) => count + 1);
  };

  /**
   * Reads the bot, its proposal and its last decision again, without the loading state: the page stays as it is until the answer comes.
   * The last request wins. A read that fails leaves the proposal gone from the page (it was decided, or is not what was shown) and says so.
   */
  const refresh = useCallback(async () => {
    if (id === undefined) return;
    latest.current += 1;
    const mine = latest.current;
    waitingSign.refresh();
    try {
      const [connection, waiting, last] = await Promise.all([
        bots.getConnection(id),
        proposals.listWaiting(id),
        proposals.last(id),
      ]);
      if (latest.current !== mine) return;
      // A decision with nothing to show for it gives the focus nowhere to go: it is not kept for a line that may come later.
      if (last === null) wantsDecisionFocus.current = false;
      setRefreshFailed(false);
      setLoad({ status: 'ready', connection, proposal: waiting[0] ?? null, last });
    } catch (error) {
      if (latest.current !== mine || redirectOnUnverified(error)) return;
      wantsDecisionFocus.current = false;
      setRefreshFailed(true);
      setLoad((current) =>
        current.status === 'ready' ? { ...current, proposal: null, last: null } : current,
      );
    }
  }, [id, bots, proposals, waitingSign, redirectOnUnverified]);

  const decided = (decision: Decision) => {
    // The card is gone at once; what became of the decision is read next. The same words go to a screen reader: the card they were on is no more.
    setLoad((current) => (current.status === 'ready' ? { ...current, proposal: null } : current));
    announce(decision === 'approve' ? APPROVED_ANNOUNCEMENT : SKIPPED_ANNOUNCEMENT);
    wantsDecisionFocus.current = true;
    void refresh();
  };

  const modeChanged = (connection: Connection) => {
    setLoad((current) =>
      current.status === 'ready' ? { ...current, connection, proposal: null } : current,
    );
    if (connection.mode !== undefined) announce(MODE_CHANGED_ANNOUNCEMENT[connection.mode]);
    setModeFocus((count) => count + 1);
    // Becoming automatic closes a waiting proposal (the worker does it); the page and the bar read what is left.
    void refresh();
  };

  /** True once, if a decision is waiting for the focus: the page asks when the line of the last decision is on it. */
  const takeDecisionFocus = useCallback(() => {
    const wants = wantsDecisionFocus.current;
    wantsDecisionFocus.current = false;
    return wants;
  }, []);

  return {
    id,
    load,
    retry,
    refreshFailed,
    modeFocus,
    takeDecisionFocus,
    decided,
    modeChanged,
    refresh,
  };
};
