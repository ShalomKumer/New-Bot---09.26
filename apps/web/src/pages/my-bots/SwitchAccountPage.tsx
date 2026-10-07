import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { EXCHANGE_NAMES, exchangeIdSchema, isSupportedExchange } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { CatalogBot, Connection } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { Layout } from '../../components/Layout.js';
import { LoadingState } from '../../components/LoadingState.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { NotFoundPage } from '../NotFoundPage.js';
import { AccountForm, type AccountFormValues } from '../strategies/AccountForm.js';
import { ExchangePicker } from '../strategies/ExchangePicker.js';
import { GuideWizard, type KeyStepProps, type WizardStep } from '../strategies/GuideWizard.js';
import { SwitchConfirm, SwitchDone, type SwitchFailure } from './SwitchConfirm.js';

const TITLE = 'החלפת חשבון מסחר';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'not-found' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly connection: Connection; readonly bot: CatalogBot };

/** A key the exchange accepted, waiting for the user's confirmation. Held in memory only. */
interface Checked {
  readonly exchange: ExchangeId;
  readonly values: AccountFormValues;
}

/** `?step=3` is a guide screen, `?step=connect` the key, `?step=confirm` the last look. */
type Screen = WizardStep | 'confirm';

const parseStep = (raw: string | null): Screen | null => {
  if (raw === 'connect' || raw === 'confirm') return raw;
  if (raw !== null && /^[1-9][0-9]{0,2}$/.test(raw)) return Number(raw);
  return null;
};

const failureOf = (error: unknown): SwitchFailure => ({
  message: describeError(error),
  waitingForSignal: error instanceof ApiError && error.code === 'SIGNAL_IN_PROGRESS',
});

interface SwitchKeyStepProps extends KeyStepProps {
  readonly connectionId: string;
  readonly exchange: ExchangeId;
  readonly initial: AccountFormValues | undefined;
  readonly onChecked: (values: AccountFormValues) => void;
}

/**
 * The last guide screen when moving a bot: the new sub-account and its key. Pressing the button
 * only asks the exchange whether the key can be used - nothing is saved until the user confirms.
 */
const SwitchKeyStep = ({
  connectionId,
  exchange,
  initial,
  guideIsEmpty,
  onBack,
  onChecked,
}: SwitchKeyStepProps) => {
  const client = useBotsClient();

  return (
    <div className="flex max-w-md flex-col gap-5">
      {guideIsEmpty && <Alert tone="info">המדריך לבורסה הזו עדיין לא נכתב.</Alert>}
      <p className="text-ink-muted">
        הזינו את פרטי תת-החשבון החדש ב-{EXCHANGE_NAMES[exchange]} ואת המפתח שיצרתם. המפתח חייב להיות
        עם הרשאת מסחר בלבד. מפתח שמאפשר משיכת כספים יידחה.
      </p>
      <AccountForm
        submitLabel="בדיקת המפתח והמשך"
        {...(initial !== undefined ? { initial } : {})}
        onSubmit={async (values) => {
          await client.checkConnectionAccount(connectionId, {
            exchange,
            apiKey: values.apiKey,
            apiSecret: values.apiSecret,
          });
          onChecked(values);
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
 * Moving a bot to another sub-account, on this exchange or another: the same guide and key form as
 * starting a bot, then a confirmation. The key is checked with the exchange first and kept only in
 * this page's memory; the server checks it again and writes the move in one step, so leaving at any
 * point leaves the bot exactly where it was.
 */
export const SwitchAccountPage = () => {
  const { id } = useParams<{ id: string }>();
  const client = useBotsClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [checked, setChecked] = useState<Checked | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<SwitchFailure | null>(null);
  const [moved, setMoved] = useState<Connection | null>(null);

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;

    client
      .getConnection(id)
      .then(async (connection) => ({ connection, bot: await client.getBot(connection.botId) }))
      .then(({ connection, bot }) => {
        if (!cancelled) setLoad({ status: 'ready', connection, bot });
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        if (error instanceof ApiError && error.status === 404) {
          setLoad({ status: 'not-found' });
          return;
        }
        setLoad({ status: 'error', message: describeError(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [id, client, redirectOnUnverified]);

  if (id === undefined || load.status === 'not-found') return <NotFoundPage />;
  if (load.status === 'loading') {
    return (
      <Layout title={TITLE}>
        <LoadingState />
      </Layout>
    );
  }
  if (load.status === 'error') {
    return (
      <Layout title={TITLE}>
        <Alert tone="error">{load.message}</Alert>
      </Layout>
    );
  }

  if (moved !== null) {
    return (
      <Layout title={TITLE} maxWidth="lg">
        <SwitchDone account={moved.account} />
      </Layout>
    );
  }

  const { connection, bot } = load;

  // The URL is the flow's place: `?exchange=binance&step=connect`. Anything it names that the
  // strategy or the platform does not offer is ignored, and the user is back at the exchange choice.
  const requested = exchangeIdSchema.safeParse(searchParams.get('exchange'));
  const exchange: ExchangeId | null =
    requested.success &&
    isSupportedExchange(requested.data) &&
    bot.supportedExchanges.includes(requested.data)
      ? requested.data
      : null;
  const step = parseStep(searchParams.get('step'));

  // The confirmation exists only for a key this page checked: after a refresh there is none, and
  // the user is back at the key form.
  const confirming =
    exchange !== null && step === 'confirm' && checked !== null && checked.exchange === exchange;
  const wizardStep: WizardStep = step === 'confirm' ? 'connect' : (step ?? 1);

  const goTo = (screen: Screen) => {
    if (exchange !== null) setSearchParams({ exchange, step: String(screen) });
  };

  const leaveExchange = () => {
    setChecked(null);
    setFailure(null);
    setSearchParams({});
  };

  const handleChecked = (exchangeOfKey: ExchangeId, values: AccountFormValues) => {
    setChecked({ exchange: exchangeOfKey, values });
    setFailure(null);
    goTo('confirm');
  };

  const handleConfirm = async () => {
    if (checked === null) return;
    setSubmitting(true);
    setFailure(null);
    try {
      const updated = await client.switchConnectionAccount(connection.id, {
        exchange: checked.exchange,
        ...checked.values,
      });
      // Moved. The secret is no longer needed on this page: drop it.
      setChecked(null);
      setMoved(updated);
    } catch (error) {
      if (!redirectOnUnverified(error)) setFailure(failureOf(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout title={TITLE} maxWidth="lg">
      <div className="flex flex-col gap-1 text-ink-muted">
        <p>
          בוט:{' '}
          <Link
            to={`/strategies/${bot.id}`}
            className="font-medium text-ink underline underline-offset-4"
          >
            {bot.name}
          </Link>{' '}
          · {bot.symbol} · {bot.timeframe}
        </p>
        <p>
          מחובר כרגע ל-{EXCHANGE_NAMES[connection.account.exchange]} · {connection.account.label}
        </p>
      </div>

      <section className="flex flex-col gap-4 border-t border-line pt-8">
        {!confirming && (
          <Alert tone="info">
            שום דבר לא נשמר עד שתאשרו בסוף. אם תעזבו באמצע, הבוט ימשיך כמו שהוא על החשבון הנוכחי.{' '}
            <Link to="/bots" className="font-medium underline underline-offset-4">
              ביטול וחזרה לבוטים
            </Link>
          </Alert>
        )}

        {exchange === null ? (
          <ExchangePicker bot={bot} onPick={(picked) => setSearchParams({ exchange: picked })} />
        ) : confirming ? (
          <SwitchConfirm
            from={connection.account}
            to={{ exchange: checked.exchange, label: checked.values.label }}
            submitting={submitting}
            failure={failure}
            onConfirm={() => void handleConfirm()}
            onBack={() => {
              setFailure(null);
              goTo('connect');
            }}
          />
        ) : (
          <GuideWizard
            key={exchange}
            exchange={exchange}
            step={wizardStep}
            onStep={goTo}
            onLeave={leaveExchange}
            keyStep={(props) => (
              <SwitchKeyStep
                {...props}
                connectionId={connection.id}
                exchange={exchange}
                initial={checked?.exchange === exchange ? checked.values : undefined}
                onChecked={(values) => handleChecked(exchange, values)}
              />
            )}
          />
        )}
      </section>
    </Layout>
  );
};
