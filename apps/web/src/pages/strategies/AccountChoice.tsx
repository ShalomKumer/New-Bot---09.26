import { EXCHANGE_NAMES } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { ExchangeAccount } from '../../api/botsClient.js';
import { Button } from '../../components/Button.js';
import { TextButton } from '../../components/TextButton.js';
import { useFocusOnMount } from '../../hooks/useFocusOnMount.js';
import { ExistingAccountForm } from './ExistingAccountForm.js';

export interface AccountChoiceProps {
  readonly botId: string;
  readonly exchange: ExchangeId;
  /** The user's free, usable sub-accounts on this exchange. There is at least one. */
  readonly accounts: readonly ExchangeAccount[];
  readonly onConnectNew: () => void;
  readonly onChooseOtherExchange: () => void;
}

/** The user already has a sub-account on this exchange: start on it, or connect another. */
export const AccountChoice = ({
  botId,
  exchange,
  accounts,
  onConnectNew,
  onChooseOtherExchange,
}: AccountChoiceProps) => {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();

  return (
    <div className="flex max-w-md flex-col gap-6">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold tracking-tight outline-none"
      >
        תת-חשבון ב-{EXCHANGE_NAMES[exchange]}
      </h2>
      <ExistingAccountForm botId={botId} accounts={accounts} />
      <div className="flex flex-col items-start gap-3 border-t border-line pt-6">
        <p className="text-ink-muted">או חברו תת-חשבון חדש, עם מדריך שלב אחר שלב.</p>
        <Button variant="secondary" onClick={onConnectNew}>
          חיבור תת-חשבון חדש
        </Button>
        <TextButton className="-ms-3" onClick={onChooseOtherExchange}>
          בחירת בורסה אחרת
        </TextButton>
      </div>
    </div>
  );
};
