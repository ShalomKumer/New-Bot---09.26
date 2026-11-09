import { useNavigate } from 'react-router';
import type { ExchangeId } from '@app/shared';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { LEGAL_DOCUMENTS } from '../../legal/documents.js';
import { startedState } from '../my-bots/startedState.js';
import { AccountForm } from '../../components/exchange-account/AccountForm.js';

export interface StartBotFormProps {
  readonly botId: string;
  /** The exchange the sub-account is on: the guided flow has already chosen it. */
  readonly exchange: ExchangeId;
}

/**
 * The last screen of starting a bot: the sub-account and its key, sent with the strategy in one
 * request. The API checks the key with the exchange and refuses one that can withdraw, and stores
 * the bot and its sub-account together or not at all - so a failure leaves nothing behind, and the
 * form keeps what was typed for another try. It collects the four values and the tick on the risk
 * disclosure, which the API checks again and records for the bot that is started.
 */
export const StartBotForm = ({ botId, exchange }: StartBotFormProps) => {
  const client = useBotsClient();
  const navigate = useNavigate();

  return (
    <AccountForm
      submitLabel="חיבור והתחלת מסחר"
      requireRisk
      onSubmit={async (values) => {
        const connection = await client.createConnection({
          botId,
          exchange,
          ...values,
          // The version of the risk disclosure on this screen, which the box above was ticked for.
          riskAccepted: LEGAL_DOCUMENTS.risk.version,
        });
        // "בוטים" says what to do next for the bot that was just started.
        navigate('/bots', { state: startedState(connection.id) });
      }}
    />
  );
};
