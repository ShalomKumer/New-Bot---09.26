import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import type { Connection } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { useRealMoneyProof } from '../../trading/realMoney/useRealMoneyProof.js';
import type { SwitchFailure } from './SwitchConfirm.js';
import type { Load, Checked } from './switchFlow.js';

/**
 * The state of moving a bot to another account, and the loading of the bot being moved. The page
 * decides what to show for each state.
 */
export const useSwitchAccountPage = () => {
  const { id } = useParams<{ id: string }>();
  const client = useBotsClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [checked, setChecked] = useState<Checked | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<SwitchFailure | null>(null);
  const [moved, setMoved] = useState<Connection | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The password and the code a bot of the real exchange is moved with: typed on the confirmation, sent once, never kept.
  const proof = useRealMoneyProof();

  // A check that was in flight when the user left must not carry them back into the flow.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;

    // The strategy is read from the bot itself, not from the catalog: the catalog lists active
    // strategies only, and the owner of a bot whose strategy was switched off can still move it.
    client
      .getConnection(id)
      .then((connection) => {
        if (cancelled) return;
        // A bot whose strategy is gone cannot say which exchanges it runs on: nothing to offer.
        if (connection.bot === null) setLoad({ status: 'not-found' });
        else setLoad({ status: 'ready', connection, bot: connection.bot });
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
  }, [id, client, redirectOnUnverified, attempt]);

  /** Loads again, from the loading state. */
  const retry = () => {
    setLoad({ status: 'loading' });
    setAttempt((count) => count + 1);
  };

  return {
    id,
    client,
    searchParams,
    setSearchParams,
    redirectOnUnverified,
    load,
    setLoad,
    retry,
    checked,
    setChecked,
    submitting,
    setSubmitting,
    failure,
    setFailure,
    moved,
    setMoved,
    proof,
    alive,
  };
};
