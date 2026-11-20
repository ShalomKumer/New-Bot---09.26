import { useEffect, useState } from 'react';
import type { ExchangeId } from '@app/shared';
import type { Guide } from '../api/botsClient.js';
import { describeError } from '../api/messages.js';
import { useBotsClient } from '../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../hooks/useRedirectOnEmailNotVerified.js';

export type GuideLoad =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly guide: Guide };

/**
 * One exchange's connection guide: the same whatever the key is for (starting a bot or moving one), so both paths read it the same
 * way. The words of a failure are chosen by its code. The guide is a help and not a gate: the page decides what to do without it.
 */
export const useGuide = (exchange: ExchangeId): GuideLoad => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const [load, setLoad] = useState<GuideLoad>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;

    client
      .getGuide(exchange)
      .then((guide) => {
        if (!cancelled) setLoad({ status: 'ready', guide });
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoad({ status: 'error', message: describeError(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [client, exchange, redirectOnUnverified]);

  return load;
};
