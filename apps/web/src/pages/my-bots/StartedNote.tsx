import { EXCHANGE_NAMES } from '@app/shared';
import type { Connection } from '../../api/botsClient.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';

/**
 * Said to the person who has just started this bot: it is connected, and there is nothing in the sub-account to trade yet. The site never
 * moves money, so the next step is theirs, at the exchange.
 */
export const StartedNote = ({ connection }: { readonly connection: Connection }) => {
  // A strategy's symbol is any pair; only a USDT pair is funded with USDT, and sending a user to move
  // the wrong currency would leave the bot with nothing to buy with.
  const inUsdt = connection.bot?.symbol.endsWith('USDT') === true;
  return (
    <Alert tone="success" silent>
      <p className="font-semibold">
        הבוט חובר לתת-החשבון &quot;{connection.account.label}&quot; ב-
        {EXCHANGE_NAMES[connection.account.exchange]}.
      </p>
      <p>
        הצעד הבא: העבירו לתת-החשבון, בבורסה, את הדולרים{inUsdt ? ' (USDT)' : ''} שתרצו שהבוט יסחר
        בהם. הבוט סוחר ב-100% מהיתרה שבתת-החשבון, ולכן העבירו רק את הסכום שאתם מוכנים לסחור בו.
      </p>
    </Alert>
  );
};
