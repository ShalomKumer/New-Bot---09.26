import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { EXCHANGE_NAMES } from '@app/shared';
import type { Guide } from '../../api/botsClient.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { ArrowLeftIcon } from '../../dna/icons/icons.js';
import { PageShell } from '../../dna/shell/PageShell.js';
import { LoadingState } from '../../dna/system/LoadingState.js';
import { COLUMN_OPENS_FOR_LOAD_ERROR } from '../../dna/system/loadErrorLayout.js';
import { PageLoadError } from '../../dna/system/PageLoadError.js';
import { textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { exchangeOfEditPath, guideEditPath, safeGuideReturn } from '../../trading/guideEdit.js';
import { NotFoundPage } from '../system/NotFoundPage.js';
import { GuideEditor } from './GuideEditor.js';
import { BACK, EDIT_WHOLE_GUIDE, STEP_MISSING, singleStepTitle } from './guideContent.js';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly error: unknown }
  | { readonly status: 'ready'; readonly guide: Guide };

/**
 * The editor of one exchange's connection guide, on a page of its own (docs/design/trading.md, round 4). The operator comes here from the
 * guide of the path that starts a bot or moves one, and goes back to the very screen they left: `?return=` names it, and only one of those
 * two screens is ever followed. With `?step=<id>` it is the page of one step, opened from the guide itself: only that step, open, and it
 * goes back to the guide when the step is saved or cancelled; the id only finds a step of the guide, and one that is not there gets a note
 * and a way to the whole editor. (The flow's own `step` is inside `return=`, encoded, and is not this one.) Only an operator with
 * two-factor reaches the page (the route is behind the admin guard, and the API refuses a write from anyone else). It is a clean page of
 * the operator's area: no character, no sticker.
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
        setLoad({ status: 'error', error });
      });

    return () => {
      cancelled = true;
    };
  }, [client, exchange, redirectOnUnverified, reloads]);

  if (exchange === null) return <NotFoundPage />;

  // Leaving replaces the editor's entry: Back from the screen the operator returns to must not land on the editor again.
  /** The screen the operator left (or the strategies). */
  const backTo = safeGuideReturn(searchParams.get('return')) ?? '/strategies';
  const leave = () => navigate(backTo, { replace: true });
  /** Reads the guide again. */
  const retry = () => {
    setLoad({ status: 'loading' });
    setReloads((count) => count + 1);
  };
  // The step this page is for, found by its id among the steps of the guide; the id is never used for anything but that look.
  const wantedStep = searchParams.get('step');
  const guide = load.status === 'ready' ? load.guide : null;
  const onlyStep =
    guide === null || wantedStep === null
      ? null
      : (guide.steps.find((step) => step.id === wantedStep) ?? null);
  const stepMissing = guide !== null && wantedStep !== null && onlyStep === null;
  const title =
    guide !== null && onlyStep !== null
      ? singleStepTitle(guide.steps.indexOf(onlyStep) + 1, EXCHANGE_NAMES[exchange])
      : `עריכת המדריך ל-${EXCHANGE_NAMES[exchange]}`;

  return (
    <PageShell title={title}>
      <div className={`flex w-full max-w-3xl flex-col gap-6 pb-8 ${COLUMN_OPENS_FOR_LOAD_ERROR}`}>
        <Link to={backTo} replace className={textActionClassName('link', '-ms-2.5 self-start')}>
          <ArrowLeftIcon className="me-1.5" />
          {BACK}
        </Link>
        {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
        <h1 tabIndex={-1} className="font-display text-display outline-none">
          {title}
        </h1>

        {load.status === 'loading' && <LoadingState onRefresh={retry} />}
        {load.status === 'error' && <PageLoadError error={load.error} onRetry={retry} />}
        {load.status === 'ready' && stepMissing && (
          <>
            <Alert tone="info">{STEP_MISSING}</Alert>
            <Link
              to={guideEditPath(exchange, backTo)}
              className={textActionClassName('link', '-ms-2.5 self-start')}
            >
              {EDIT_WHOLE_GUIDE}
            </Link>
          </>
        )}
        {load.status === 'ready' && !stepMissing && (
          <GuideEditor
            // Keyed by the version it was opened at: after a reload the draft is the saved guide, never the old draft.
            key={`${exchange}-${load.guide.version}-${reloads}`}
            exchange={exchange}
            guide={load.guide}
            {...(onlyStep === null ? {} : { onlyStepId: onlyStep.id })}
            onDone={leave}
            onReload={retry}
          />
        )}
      </div>
    </PageShell>
  );
};
