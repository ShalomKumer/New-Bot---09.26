import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { exchangeIdSchema, isSupportedExchange } from '@app/shared';
import type { ConnectionMode, ExchangeId, ExchangeNetwork } from '@app/shared';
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
      /** The exchanges on which the real market is open for everyone right now: what `GET /api/real-money` answered, empty when it could not be read. */
      readonly realMoney: readonly ExchangeId[];
    };

/**
 * What the path that starts a bot on a strategy needs: the strategy and the person's bots (a person runs a strategy once), and the
 * place in the flow, which is the address: `?exchange=binance&step=3`. Anything the address names that the strategy or the platform does
 * not offer is ignored, and the person is back at the choice of the exchange. The mode the person chose is NOT in the address: it is kept
 * here, in memory, so a refresh or a shared link cannot start a bot with a mode nobody chose - the flow sends such a visit back to the
 * mode's step.
 */
export const useStartTradingPage = () => {
  const { id } = useParams<{ id: string }>();
  const client = useBotsClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // The choice is remembered WITH the strategy it was made for: a mode chosen for one strategy is never taken for another's, whatever way
  // the same page instance came to show it.
  const [chosen, setChosen] = useState<{
    readonly for: string | undefined;
    readonly mode: ConnectionMode | null;
    readonly network: ExchangeNetwork | null;
  } | null>(null);
  const mode = chosen !== null && chosen.for === id ? chosen.mode : null;
  const pickedNetwork = chosen !== null && chosen.for === id ? chosen.network : null;
  const setMode = (picked: ConnectionMode) =>
    setChosen((current) => ({
      for: id,
      mode: picked,
      network: current !== null && current.for === id ? current.network : null,
    }));

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;

    Promise.all([
      client.getBot(id),
      client.listConnections(),
      // The real market is an offer, not a need: when it cannot be read, nothing is offered and the bot is on play money, as it always was.
      client.realMoneyExchanges().catch((): readonly ExchangeId[] => []),
    ])
      .then(([bot, connections, realMoney]) => {
        if (cancelled) return;
        setLoad({ status: 'ready', bot, connections, realMoney });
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
  // The step after the exchange is the mode, and until one is chosen it is the ONLY screen: whatever step the address names, the person
  // is at the mode, and the address is brought back to say so (below) - so choosing a card does not move them on before they press "הבא".
  // The question "which money" is asked only where the real market is open for this exchange. Where it is not, the bot is on play money
  // and nothing is asked; where it is, the answer is the person's and is never preselected.
  const networkOffered =
    exchange !== null && load.status === 'ready' && load.realMoney.includes(exchange);
  const network: ExchangeNetwork | null = networkOffered ? pickedNetwork : 'testnet';
  const setNetwork = (picked: ExchangeNetwork) =>
    setChosen((current) => ({
      for: id,
      mode: current !== null && current.for === id ? current.mode : null,
      network: picked,
    }));
  const decided = mode !== null && network !== null;
  const rawStep = searchParams.get('step');
  const step: WizardStep = !decided ? 'mode' : (parseWizardStep(rawStep, true) ?? 'mode');
  const mustShowMode = exchange !== null && !decided && rawStep !== 'mode';
  useEffect(() => {
    if (mustShowMode && exchange !== null)
      setSearchParams({ exchange, step: 'mode' }, { replace: true });
  }, [mustShowMode, exchange, setSearchParams]);

  const pickExchange = (picked: ExchangeId) => setSearchParams({ exchange: picked });
  const chooseExchange = () => setSearchParams({});
  const goToStep = (next: WizardStep | 'confirm') => {
    if (exchange !== null && next !== 'confirm') {
      setSearchParams({ exchange, step: String(next) });
    }
  };

  return {
    id,
    load,
    retry,
    exchange,
    step,
    mode,
    setMode,
    network,
    networkOffered,
    setNetwork,
    decided,
    pickExchange,
    chooseExchange,
    goToStep,
  };
};
