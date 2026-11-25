import { EXCHANGE_NAMES } from '@app/shared';
import type { ConnectionMode, ExchangeId } from '@app/shared';
import type { CatalogBot } from '../../api/botsClient.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import type { KeyStepProps } from '../../trading/GuideFlow.js';
import { StartBotForm } from './StartBotForm.js';
import { StartNotice } from './StartNotice.js';

export interface StartKeyStepProps extends KeyStepProps {
  readonly bot: CatalogBot;
  readonly exchange: ExchangeId;
  /** How the bot will trade, chosen on the step before: it is sent with the key, in the one request that starts the bot. */
  readonly mode: ConnectionMode;
}

/**
 * The last screen of starting a bot (docs/design/trading.md, round 2): the sub-account and its key go in, and the bot is started on it -
 * one request, so it either starts or nothing is saved. No character and no sticker (money and risk): the three sentences, the box that
 * confirms the risk, and the orange "חיבור והתחלת מסחר". A failure leaves the form as it was, ready for another try.
 */
export const StartKeyStep = ({
  bot,
  exchange,
  mode,
  guideIsEmpty,
  onBack,
  busy,
  onBusyChange,
}: StartKeyStepProps) => (
  <div className="flex max-w-lg flex-col gap-(--sp-stack)">
    {guideIsEmpty && <Alert tone="info">המדריך לבורסה הזו עדיין לא נכתב.</Alert>}
    <p className="text-muted">
      הזינו את פרטי תת-החשבון ב-{EXCHANGE_NAMES[exchange]} ואת המפתח שיצרתם. המפתח חייב להיות עם
      הרשאת מסחר בלבד. מפתח שמאפשר משיכת כספים יידחה.
    </p>
    <StartNotice />
    <StartBotForm botId={bot.id} exchange={exchange} mode={mode} onBusyChange={onBusyChange} />
    <div>
      <Button variant="outline" disabled={busy} onClick={onBack}>
        הקודם
      </Button>
    </div>
  </div>
);
