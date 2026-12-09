import { EXCHANGE_NAMES } from '@app/shared';
import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import { Button } from '../../dna/ui/buttons/Button.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { AccountKeyForm, type AccountFormValues } from '../../trading/AccountKeyForm.js';
import type { KeyStepProps } from '../../trading/GuideFlow.js';
import { RealMoneyKeyNote } from '../../trading/realMoney/RealMoneyKeyNote.js';

export interface SwitchKeyStepProps extends KeyStepProps {
  readonly connectionId: string;
  readonly exchange: ExchangeId;
  /** The market the bot is on, which a move never changes: a bot of the real exchange is moved to another account of the real exchange. */
  readonly network: ExchangeNetwork;
  readonly initial: AccountFormValues | undefined;
  readonly onChecked: (values: AccountFormValues) => void;
}

/**
 * The key's screen when moving a bot (docs/design/trading.md, round 3): the new sub-account and its key. Pressing the button only asks
 * the exchange whether the key can be used - nothing is saved until the person confirms at the end, and there is no risk box here (the
 * bot was started already).
 */
export const SwitchKeyStep = ({
  connectionId,
  exchange,
  network,
  initial,
  guideIsEmpty,
  onBack,
  busy,
  onBusyChange,
  onChecked,
}: SwitchKeyStepProps) => {
  const client = useBotsClient();

  return (
    <div className="flex max-w-lg flex-col gap-(--sp-stack)">
      {guideIsEmpty && <Alert tone="info">המדריך לבורסה הזו עדיין לא נכתב.</Alert>}
      <p className="text-muted">
        הזינו את פרטי תת-החשבון החדש ב-{EXCHANGE_NAMES[exchange]} ואת המפתח שיצרתם. המפתח חייב להיות
        עם הרשאת מסחר בלבד. מפתח שמאפשר משיכת כספים יידחה.
      </p>
      {network === 'mainnet' && <RealMoneyKeyNote />}
      <AccountKeyForm
        submitLabel="בדיקת המפתח והמשך"
        onBusyChange={onBusyChange}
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
        <Button variant="outline" disabled={busy} onClick={onBack}>
          הקודם
        </Button>
      </div>
    </div>
  );
};
