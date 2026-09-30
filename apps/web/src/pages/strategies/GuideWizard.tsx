import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { EXCHANGE_NAMES } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { CatalogBot, ExchangeAccount, Guide } from '../../api/botsClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { LoadingState } from '../../components/LoadingState.js';
import { TextButton } from '../../components/TextButton.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useFocusOnMount } from '../../hooks/useFocusOnMount.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { ExchangeAccountForm } from '../exchange-accounts/ExchangeAccountForm.js';
import { GuideBlocks } from '../guides/GuideBlocks.js';
import { GuideEditor } from '../guides/GuideEditor.js';
import { StartNotice } from './StartNotice.js';
import { useStartBot } from './useStartBot.js';

/** A guide step by its 1-based number, or the last screen: entering the key. */
export type WizardStep = number | 'connect';

export interface GuideWizardProps {
  readonly bot: CatalogBot;
  readonly exchange: ExchangeId;
  readonly step: WizardStep;
  readonly onStep: (step: WizardStep) => void;
  /** Back out of the first screen, to wherever the user came from. */
  readonly onLeave: () => void;
}

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly guide: Guide };

interface KeyStepProps {
  readonly bot: CatalogBot;
  readonly exchange: ExchangeId;
  readonly guideIsEmpty: boolean;
  readonly onBack: () => void;
}

interface SavedPanelProps {
  readonly starting: boolean;
  readonly error: string | null;
  readonly onRetry: () => void;
}

/** Shown in place of the key form once the account is saved; it takes focus, as the form is gone. */
const SavedPanel = ({ starting, error, onRetry }: SavedPanelProps) => {
  const ref = useFocusOnMount<HTMLDivElement>();

  return (
    <div ref={ref} tabIndex={-1} className="flex max-w-md flex-col gap-4 outline-none">
      <Alert tone="success">החשבון נשמר.</Alert>
      {starting && <LoadingState />}
      {error !== null && (
        <>
          <Alert tone="error">{error}</Alert>
          <p className="text-sm text-ink-muted">
            החשבון כבר שמור, ואין צורך להזין את המפתח שוב. אפשר לנסות לחבר אליו את הבוט מחדש.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={onRetry} loading={starting}>
              ניסיון חוזר
            </Button>
            <Link
              to="/exchange-accounts"
              className="font-medium text-accent underline-offset-4 hover:underline"
            >
              לחשבונות שלי
            </Link>
          </div>
        </>
      )}
    </div>
  );
};

/**
 * The last screen: the key goes in, the account is saved, and the bot is started on it. If the
 * account is saved but starting fails, the account is kept and only the start is retried - a
 * second submit of the form would be refused as a duplicate and would make the user retype the key.
 */
const KeyStep = ({ bot, exchange, guideIsEmpty, onBack }: KeyStepProps) => {
  const { start, starting, error } = useStartBot(bot.id);
  const [created, setCreated] = useState<ExchangeAccount | null>(null);

  if (created !== null) {
    return <SavedPanel starting={starting} error={error} onRetry={() => void start(created.id)} />;
  }

  return (
    <div className="flex max-w-md flex-col gap-5">
      {guideIsEmpty && <Alert tone="info">המדריך לבורסה הזו עדיין לא נכתב.</Alert>}
      <p className="text-ink-muted">
        הזינו את פרטי תת-החשבון ב-{EXCHANGE_NAMES[exchange]} ואת המפתח שיצרתם. המפתח חייב להיות עם
        הרשאת מסחר בלבד. מפתח שמאפשר משיכת כספים יידחה.
      </p>
      <StartNotice />
      <ExchangeAccountForm
        exchange={exchange}
        submitLabel="חיבור והתחלת מסחר"
        onCreated={(account) => {
          setCreated(account);
          void start(account.id);
        }}
      />
      <div>
        <Button variant="secondary" onClick={onBack}>
          הקודם
        </Button>
      </div>
    </div>
  );
};

/**
 * The step-by-step path to a connected sub-account: the exchange's guide, one step per screen,
 * then the key. Each screen is a place in the URL, so back and refresh land where the user was.
 */
export const GuideWizard = ({ bot, exchange, step, onStep, onLeave }: GuideWizardProps) => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const { user } = useAuth();
  // Presentation only: the API refuses a guide write from anyone who is not an admin.
  const isAdmin = user?.role === 'admin';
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
        <KeyStep bot={bot} exchange={exchange} guideIsEmpty={false} onBack={onLeave} />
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
        <KeyStep bot={bot} exchange={exchange} guideIsEmpty={steps.length === 0} onBack={goBack} />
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
