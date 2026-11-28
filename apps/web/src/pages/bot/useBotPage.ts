import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import type { Connection } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useExchangeStatusClient } from '../../contexts/ExchangeStatusClientContext.js';
import { useHeldOrdersClient } from '../../contexts/HeldOrdersClientContext.js';
import { useProposalsClient } from '../../contexts/ProposalsClientContext.js';
import { useWaitingDecisions } from '../../contexts/WaitingDecisionsContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { DISMISSED_STATUS, RESUMED_STATUS } from '../../lib/bots/heldOrderWords.js';
import { MODE_CHANGED_ANNOUNCEMENT } from '../../lib/bots/modeWords.js';
import { APPROVED_ANNOUNCEMENT, SKIPPED_ANNOUNCEMENT } from './botPageWords.js';
import { readBotData, readOutageOf, type BotData } from './readBotData.js';
import type { HeldDecision } from './useHeldOrderCard.js';
import type { Decision } from './useProposalCard.js';

/**
 * A line the page keeps where a card was: what a decision about a held order did, or why a decision was refused when its card is gone. The
 * words, and a count so that each one takes the focus once.
 */
export interface PageLine {
  readonly botId: string;
  readonly words: string;
  readonly count: number;
}

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'not-found' }
  | { readonly status: 'error'; readonly error: unknown }
  | ({ readonly status: 'ready' } & BotData);

/**
 * The data and the actions of the bot's page: the bot, what waits for a decision (a proposal, orders held for their owner), its last decision
 * and whether its exchange is working, asked for together when the page arrives and again on a retry (`readBotData`). After a decision the page
 * reads them again (what the order of an approval became is the answer to "did it work?"), and tells the bar's sign to ask again too. After a
 * decision or a mode change the focus goes to the place the change happened - the line of the last decision, the line a held order leaves, the
 * mode's flag - because the control that was pressed has gone or is the wrong place to land.
 */
export const useBotPage = () => {
  const { id } = useParams<{ id: string }>();
  const bots = useBotsClient();
  const proposals = useProposalsClient();
  const heldOrders = useHeldOrdersClient();
  const exchangeStatus = useExchangeStatusClient();
  const clients = useMemo(
    () => ({ bots, proposals, heldOrders, exchangeStatus }),
    [bots, proposals, heldOrders, exchangeStatus],
  );
  const waitingSign = useWaitingDecisions();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const announce = useAnnounce();

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // A reread that failed: after a decision that was taken, or after anything else.
  const [refreshFailed, setRefreshFailed] = useState<'after-decision' | 'other' | null>(null);
  const [modeFocus, setModeFocus] = useState(0);
  const [line, setLine] = useState<PageLine | null>(null);
  // The focus after a decision goes to the line of the last decision ONCE, when it is on the page: a flag read by the page, never a counter
  // that stays above zero (a later read of the page would take the focus back from wherever the person has gone).
  const wantsDecisionFocus = useRef(false);
  const latest = useRef(0);

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;

    readBotData(clients, id)
      .then((data) => {
        if (!cancelled) setLoad({ status: 'ready', ...data });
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
  }, [id, clients, redirectOnUnverified, attempt]);

  /** Loads again, from the loading state. */
  const retry = () => {
    setLoad({ status: 'loading' });
    setAttempt((count) => count + 1);
  };

  /**
   * Reads the page again, without the loading state: it stays as it is until the answer comes. The last request wins. A read that fails leaves
   * what waited gone from the page (it was decided, or is not what was shown) and says so - and says a decision was saved only when one was.
   * Resolves to what was read, `null` when the read failed, and `undefined` when a later read took its place.
   */
  const refresh = useCallback(
    async (afterDecision = false) => {
      if (id === undefined) return undefined;
      latest.current += 1;
      const mine = latest.current;
      waitingSign.refresh();
      try {
        const data = await readBotData(clients, id);
        if (latest.current !== mine) return undefined;
        // A decision with nothing to show for it gives the focus nowhere to go: it is not kept for a line that may come later.
        if (data.last === null) wantsDecisionFocus.current = false;
        setRefreshFailed(null);
        setLoad({ status: 'ready', ...data });
        return data;
      } catch (error) {
        if (latest.current !== mine || redirectOnUnverified(error)) return undefined;
        wantsDecisionFocus.current = false;
        setRefreshFailed(afterDecision ? 'after-decision' : 'other');
        setLoad((current) =>
          current.status === 'ready'
            ? { ...current, proposal: null, held: [], last: null }
            : current,
        );
        return null;
      }
    },
    [id, clients, waitingSign, redirectOnUnverified],
  );

  /** Reads only whether the bot's exchange is working: a refusal said it is not, and the card must close and say why. */
  const readOutage = useCallback(async () => {
    if (id === undefined) return;
    const outage = await readOutageOf(exchangeStatus, id);
    setLoad((current) =>
      current.status === 'ready' && current.connection.id === id ? { ...current, outage } : current,
    );
  }, [id, exchangeStatus]);

  const decided = (decision: Decision) => {
    // The card is gone at once; what became of the decision is read next. The same words go to a screen reader: the card they were on is no more.
    setLoad((current) => (current.status === 'ready' ? { ...current, proposal: null } : current));
    announce(decision === 'approve' ? APPROVED_ANNOUNCEMENT : SKIPPED_ANNOUNCEMENT);
    setLine(null);
    wantsDecisionFocus.current = true;
    void refresh(true);
  };

  /** Puts words on the page where a card was; the focus goes to them. */
  const showLine = useCallback(
    (words: string) => {
      if (id === undefined) return;
      setLine((current) => ({ botId: id, words, count: (current?.count ?? 0) + 1 }));
    },
    [id],
  );

  /**
   * A decision was refused because the thing is not as the page showed it: the page reads again. When the card is gone after that, its reason
   * would go with it - and the focus on its button - so the words stay on the page and take the focus.
   */
  const cardWentStale = async (words: string, stillShown: (data: BotData) => boolean) => {
    const data = await refresh();
    if (data === undefined) return;
    if (data === null || !stillShown(data)) showLine(words);
  };

  const heldDecided = (orderId: string, decision: HeldDecision) => {
    if (id === undefined) return;
    const words = decision === 'resume' ? RESUMED_STATUS : DISMISSED_STATUS;
    // The card is gone at once; the line that stays takes the focus, and the same words go to a screen reader.
    setLoad((current) =>
      current.status === 'ready'
        ? { ...current, held: current.held.filter((order) => order.id !== orderId) }
        : current,
    );
    announce(words);
    showLine(words);
    wantsDecisionFocus.current = false;
    void refresh(true);
  };

  const modeChanged = (connection: Connection) => {
    setLoad((current) =>
      current.status === 'ready' ? { ...current, connection, proposal: null } : current,
    );
    if (connection.mode !== undefined) announce(MODE_CHANGED_ANNOUNCEMENT[connection.mode]);
    setModeFocus((count) => count + 1);
    // Becoming automatic closes a waiting proposal (the worker does it); the page and the bar read what is left.
    void refresh(true);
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
    line: line !== null && line.botId === id ? line : null,
    heldDecided,
    cardWentStale,
    readOutage,
    decided,
    modeChanged,
    refresh,
  };
};
