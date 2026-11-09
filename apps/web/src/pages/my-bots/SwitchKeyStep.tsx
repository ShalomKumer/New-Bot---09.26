import { EXCHANGE_NAMES } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import {
  AccountForm,
  type AccountFormValues,
} from '../../components/exchange-account/AccountForm.js';
import type { KeyStepProps } from '../../components/exchange-account/GuideWizard.js';

export interface SwitchKeyStepProps extends KeyStepProps {
  readonly connectionId: string;
  readonly exchange: ExchangeId;
  readonly initial: AccountFormValues | undefined;
  readonly onChecked: (values: AccountFormValues) => void;
}

/**
 * The last guide screen when moving a bot: the new sub-account and its key. Pressing the button
 * only asks the exchange whether the key can be used - nothing is saved until the user confirms.
 */
export const SwitchKeyStep = ({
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
