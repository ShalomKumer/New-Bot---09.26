import { EXCHANGE_NAMES } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { CatalogBot } from '../../api/botsClient.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { StartBotForm } from './StartBotForm.js';
import { StartNotice } from './StartNotice.js';
import type { KeyStepProps } from '../../components/exchange-account/GuideWizard.js';

export interface StartKeyStepProps extends KeyStepProps {
  readonly bot: CatalogBot;
  readonly exchange: ExchangeId;
}

/**
 * The last screen of starting a bot: the sub-account and its key go in, and the bot is started on
 * it - one request, so it either starts or nothing is saved. A failure leaves the form as it was,
 * ready for another try.
 */
export const StartKeyStep = ({ bot, exchange, guideIsEmpty, onBack }: StartKeyStepProps) => (
  <div className="flex max-w-md flex-col gap-5">
    {guideIsEmpty && <Alert tone="info">המדריך לבורסה הזו עדיין לא נכתב.</Alert>}
    <p className="text-ink-muted">
      הזינו את פרטי תת-החשבון ב-{EXCHANGE_NAMES[exchange]} ואת המפתח שיצרתם. המפתח חייב להיות עם
      הרשאת מסחר בלבד. מפתח שמאפשר משיכת כספים יידחה.
    </p>
    <StartNotice />
    <StartBotForm botId={bot.id} exchange={exchange} />
    <div>
      <Button variant="secondary" onClick={onBack}>
        הקודם
      </Button>
    </div>
  </div>
);
