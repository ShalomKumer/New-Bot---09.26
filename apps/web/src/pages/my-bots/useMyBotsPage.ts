import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Connection, ReplaceConnectionKeyInput } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { startedConnectionIdOf } from './startedState.js';

/**
 * The data and the actions of the bots page: the person's bots, the note after one was started, and what each card can do. What stops a
 * bot (its strategy was switched off, the site cannot reach its account) is said by that bot's own card and not by a banner over the page
 * (docs/design/trading.md, round 3).
 */
export const useMyBotsPage = () => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const location = useLocation();
  const navigate = useNavigate();
  const announce = useAnnounce();

  const [connections, setConnections] = useState<readonly Connection[] | null>(null);
  const [failure, setFailure] = useState<{ readonly error: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Which bot the person has just started (from the start flow), read once. The note is for this visit only: it is taken out of the
  // history entry, since a reload keeps an entry's state and coming Back to it would say it again.
  const [startedId] = useState(() => startedConnectionIdOf(location.state));
  useEffect(() => {
    if (startedConnectionIdOf(location.state) === null) return;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location.pathname, location.search, location.state, navigate]);
  // Counts deleted bots: the card with the focus is gone, and the heading is the place to land.
  const [deleted, setDeleted] = useState(0);
  useEffect(() => {
    if (deleted > 0) focusPageHeading();
  }, [deleted]);

  useEffect(() => {
    let cancelled = false;

    client
      .listConnections()
      .then((connectionList) => {
        if (cancelled) return;
        setFailure(null);
        setConnections(connectionList);
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setFailure({ error });
      });

    return () => {
      cancelled = true;
    };
  }, [client, redirectOnUnverified, attempt]);

  /** Loads again, from the loading state. */
  const retry = () => {
    setFailure(null);
    setConnections(null);
    setAttempt((count) => count + 1);
  };

  /** Puts the connection the API just returned in place of the one on screen. */
  const show = (updated: Connection) =>
    setConnections((current) =>
      (current ?? []).map((connection) => (connection.id === updated.id ? updated : connection)),
    );

  const handleToggleStatus = async (id: string, next: 'active' | 'paused') => {
    show(await client.changeConnectionStatus(id, next));
  };

  const handleReplaceKey = async (id: string, input: ReplaceConnectionKeyInput) => {
    try {
      show(await client.replaceConnectionKey(id, input));
    } catch (error) {
      // The bot was moved to another account while the key was being checked (another tab): the
      // refusal says to look at what is connected, so the card must show it.
      if (error instanceof ApiError && error.code === 'ACCOUNT_CHANGED_CONCURRENTLY') {
        try {
          show(await client.getConnection(id));
        } catch {
          // The refusal is what the user needs to see; a card that stays as it was is not worse.
        }
      }
      throw error;
    }
  };

  const handleDelete = async (id: string) => {
    await client.deleteConnection(id);
    setConnections((current) => (current ?? []).filter((connection) => connection.id !== id));
    setDeleted((count) => count + 1);
  };

  const rows = connections ?? [];
  const started = startedId === null ? undefined : rows.find((row) => row.id === startedId);
  const announcedStart = useRef(false);
  useEffect(() => {
    if (started === undefined || announcedStart.current) return;
    announcedStart.current = true;
    announce('הבוט חובר לתת-החשבון. הצעד הבא: להעביר דולרים לתת-החשבון בבורסה.');
  }, [started, announce]);

  return {
    connections,
    failure,
    retry,
    handleToggleStatus,
    handleReplaceKey,
    handleDelete,
    started,
  };
};
