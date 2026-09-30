import { useState } from 'react';
import type { FormEvent } from 'react';
import type { ExchangeAccount } from '../../api/botsClient.js';
import { Alert } from '../../components/Alert.js';
import { Button } from '../../components/Button.js';
import { StartNotice } from './StartNotice.js';
import { useStartBot } from './useStartBot.js';

export interface ExistingAccountFormProps {
  readonly botId: string;
  /** Only accounts that are usable, on a supported exchange, and not already running a bot. */
  readonly accounts: readonly ExchangeAccount[];
}

/** Starting on a sub-account the user already connected: nothing to learn, nothing to paste. */
export const ExistingAccountForm = ({ botId, accounts }: ExistingAccountFormProps) => {
  const { start, starting, error } = useStartBot(botId);
  const [selectedAccountId, setSelectedAccountId] = useState('');

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedAccountId === '') return;
    void start(selectedAccountId);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error !== null && <Alert tone="error">{error}</Alert>}

      <StartNotice />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="exchangeAccountId" className="text-sm font-medium">
          חשבון בורסה
        </label>
        <select
          id="exchangeAccountId"
          value={selectedAccountId}
          onChange={(event) => setSelectedAccountId(event.target.value)}
          disabled={starting}
          className="h-11 w-full rounded-xl border border-line bg-surface px-4 text-base text-ink transition-colors focus:outline-2 focus:outline-offset-0 focus:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
        >
          <option value="" disabled>
            בחרו חשבון
          </option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.label}
            </option>
          ))}
        </select>
      </div>

      <Button
        type="submit"
        loading={starting}
        disabled={selectedAccountId === ''}
        className="w-full"
      >
        להתחיל לסחור
      </Button>
    </form>
  );
};
