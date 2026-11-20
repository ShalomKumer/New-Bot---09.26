import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { EXCHANGE_NAMES } from '@app/shared';
import type { Guide } from '../../api/botsClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { Layout } from '../../components/layout/Layout.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { TextButton } from '../../components/ui/TextButton.js';
import { GuideEditor } from '../../components/guide/GuideEditor.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { exchangeOfEditPath, safeGuideReturn } from '../../trading/guideEdit.js';
import { NotFoundPage } from '../system/NotFoundPage.js';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly guide: Guide };

/**
 * The editor of one exchange's connection guide, on a page of its own (docs/design/trading.md, round 4; the new look of the editor itself is
 * the next branch's). The operator comes here from the guide of the path that starts a bot or moves one, and goes back to the very screen they
 * left: `?return=` names it, and only one of those two screens is ever followed. Only an operator with two-factor reaches it (the route is
 * behind the admin guard, and the API refuses a write from anyone else).
 */
export const GuideEditPage = () => {
  const { exchange: raw } = useParams<{ exchange: string }>();
  const exchange = exchangeOfEditPath(raw);
  const client = useBotsClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    if (exchange === null) return;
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
  }, [client, exchange, redirectOnUnverified, reloads]);

  if (exchange === null) return <NotFoundPage />;

  // Leaving replaces the editor's entry: Back from the screen the operator returns to must not land on the editor again.
  /** Back to the screen the operator left (or the strategies). */
  const leave = () =>
    navigate(safeGuideReturn(searchParams.get('return')) ?? '/strategies', { replace: true });
  /** Reads the guide again. */
  const retry = () => {
    setLoad({ status: 'loading' });
    setReloads((count) => count + 1);
  };
  const title = `עריכת המדריך ל-${EXCHANGE_NAMES[exchange]}`;

  return (
    <Layout title={title} maxWidth="lg">
      {load.status === 'loading' && <LoadingState />}
      {load.status === 'error' && (
        <div className="flex flex-col gap-4">
          <Alert tone="error">{load.message}</Alert>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={retry}>
              נסו שוב
            </Button>
            <TextButton onClick={leave}>חזרה</TextButton>
          </div>
        </div>
      )}
      {load.status === 'ready' && (
        <GuideEditor
          exchange={exchange}
          guide={load.guide}
          onSaved={leave}
          onCancel={leave}
          onReload={retry}
        />
      )}
    </Layout>
  );
};
