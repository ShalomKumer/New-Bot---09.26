import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ExchangeId } from '@app/shared';
import type { Guide } from '../../api/botsClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { TextButton } from '../../components/ui/TextButton.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useAdminAccess } from '../../hooks/useAdminAccess.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { GuideBlocks } from '../guides/GuideBlocks.js';
import { GuideEditor } from '../guides/GuideEditor.js';

/** A guide step by its 1-based number, or the last screen: entering the key. */
export type WizardStep = number | 'connect';

/** What the last screen is told by the guide it sits at the end of. */
export interface KeyStepProps {
  /** Nobody has written the guide for this exchange yet. */
  readonly guideIsEmpty: boolean;
  /** Back to the last guide screen, or out of the flow when there is none. */
  readonly onBack: () => void;
}

export interface GuideWizardProps {
  readonly exchange: ExchangeId;
  readonly step: WizardStep;
  readonly onStep: (step: WizardStep) => void;
  /** Back out of the first screen, to wherever the user came from. */
  readonly onLeave: () => void;
  /**
   * The last screen, where the key goes in. The guide is the same whatever the key is for -
   * starting a bot, or moving one to another account - so the caller says what happens to it.
   */
  readonly keyStep: (props: KeyStepProps) => ReactNode;
}

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly guide: Guide };

/**
 * The step-by-step path to a connected sub-account: the exchange's guide, one step per screen,
 * then the key. Each screen is a place in the URL, so back and refresh land where the user was.
 */
export const GuideWizard = ({ exchange, step, onStep, onLeave, keyStep }: GuideWizardProps) => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  // Presentation only: the API refuses a guide write from anyone who is not an admin with two-factor on.
  const { isAdmin } = useAdminAccess();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [editing, setEditing] = useState(false);
  const [reloads, setReloads] = useState(0);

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
  }, [client, exchange, redirectOnUnverified, reloads]);

  // Arriving on a screen - from the exchange choice, the previous step, or the editor - moves the
  // reader to its heading, so a screen reader announces it and the next press of Tab starts from
  // the top of the new content.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const ready = load.status === 'ready';
  useEffect(() => {
    if (ready && !editing) headingRef.current?.focus();
  }, [step, ready, editing]);

  if (load.status === 'loading') return <LoadingState />;
  if (load.status === 'error') {
    // The guide is a help, not a gate: without it the user can still enter a key they already have.
    return (
      <div className="flex flex-col gap-6">
        <Alert tone="error">{load.message}</Alert>
        <p className="text-ink-muted">אם המפתח כבר מוכן, אפשר להמשיך גם בלי המדריך.</p>
        {keyStep({ guideIsEmpty: false, onBack: onLeave })}
      </div>
    );
  }

  if (editing) {
    return (
      <GuideEditor
        exchange={exchange}
        guide={load.guide}
        onSaved={(guide) => {
          setLoad({ status: 'ready', guide });
          setEditing(false);
        }}
        onCancel={() => setEditing(false)}
        onReload={() => {
          setEditing(false);
          setLoad({ status: 'loading' });
          setReloads((count) => count + 1);
        }}
      />
    );
  }

  const { steps } = load.guide;
  const total = steps.length + 1;
  const number = step === 'connect' || step > steps.length ? total : step;
  const onKeyScreen = number === total;
  const current = onKeyScreen ? undefined : steps[number - 1];

  const goBack = () => {
    if (number > 1) onStep(onKeyScreen ? steps.length : number - 1);
    else onLeave();
  };
  const goNext = () => onStep(number + 1 >= total ? 'connect' : number + 1);

  return (
    <div className="flex flex-col gap-6">
      {isAdmin && (
        <div className="-ms-3">
          <TextButton onClick={() => setEditing(true)}>
            {steps.length === 0 ? 'כתיבת המדריך' : 'עריכת המדריך'}
          </TextButton>
        </div>
      )}

      {total > 1 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-ink-muted">
            שלב {number} מתוך {total}
          </p>
          <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-accent"
              style={{ width: `${(number / total) * 100}%` }}
            />
          </div>
        </div>
      )}

      <h2
        ref={headingRef}
        tabIndex={-1}
        className="text-xl font-semibold tracking-tight outline-none"
      >
        {current?.title ?? 'חיבור המפתח'}
      </h2>

      {current !== undefined ? (
        <GuideBlocks blocks={current.blocks} imageUrl={client.guideImageUrl} />
      ) : (
        keyStep({ guideIsEmpty: steps.length === 0, onBack: goBack })
      )}

      {!onKeyScreen && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
          <Button variant="secondary" onClick={goBack}>
            הקודם
          </Button>
          <Button onClick={goNext}>{number + 1 === total ? 'להזנת המפתח' : 'הבא'}</Button>
          <TextButton onClick={() => onStep('connect')}>יש לי כבר מפתח, לדלג להזנה</TextButton>
        </div>
      )}
    </div>
  );
};
