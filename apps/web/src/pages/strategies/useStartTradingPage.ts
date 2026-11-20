import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { exchangeIdSchema, isSupportedExchange } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { CatalogBot, Connection } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { parseWizardStep, type WizardStep } from '../../trading/wizardStep.js';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'not-found' }
  | { readonly status: 'error'; readonly error: unknown }
  | {
      readonly status: 'ready';
      readonly bot: CatalogBot;
      readonly connections: readonly Connection[];
    };

/**
 * What the path that starts a bot on a strategy needs: the strategy and the person's bots (a person runs a strategy once), and the
 * place in the flow, which is the address: `?exchange=binance&step=3`. Anything the address names that the strategy or the platform does
 * not offer is ignored, and the person is back at the choice of the exchange.
 */
export const useStartTradingPage = () => {
  const { id } = useParams<{ id: string }>();
  const client = useBotsClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;

    Promise.all([client.getBot(id), client.listConnections()])
      .then(([bot, connections]) => {
        if (cancelled) return;
        setLoad({ status: 'ready', bot, connections });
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

  const bot = load.status === 'ready' ? load.bot : null;
  const requested = exchangeIdSchema.safeParse(searchParams.get('exchange'));
  const exchange: ExchangeId | null =
    bot !== null &&
    requested.success &&
    isSupportedExchange(requested.data) &&
    bot.supportedExchanges.includes(requested.data)
      ? requested.data
      : null;
  const step: WizardStep = parseWizardStep(searchParams.get('step')) ?? 1;

  const pickExchange = (picked: ExchangeId) => setSearchParams({ exchange: picked });
  const chooseExchange = () => setSearchParams({});
  const goToStep = (next: WizardStep | 'confirm') => {
    if (exchange !== null && next !== 'confirm') {
      setSearchParams({ exchange, step: String(next) });
    }
  };

  return { id, load, retry, exchange, step, pickExchange, chooseExchange, goToStep };
};
