import { useNavigate } from 'react-router';
import type { ConnectionMode, ExchangeId, ExchangeNetwork } from '@app/shared';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { LEGAL_DOCUMENTS } from '../../legal/documents.js';
import { startedState } from '../my-bots/startedState.js';
import { AccountKeyForm } from '../../trading/AccountKeyForm.js';

export interface StartBotFormProps {
  readonly botId: string;
  /** The exchange the sub-account is on: the guided flow has already chosen it. */
  readonly exchange: ExchangeId;
  /** How the bot will trade: required, so a bot cannot be started without the choice being made. */
  readonly mode: ConnectionMode;
  /** The market of the key: `mainnet` adds the password and the code to the form and to the request, `testnet` sends neither. */
  readonly network: ExchangeNetwork;
  /** Passed on to the form: it says when it is sending. */
  readonly onBusyChange?: ((busy: boolean) => void) | undefined;
}

/**
 * The last screen of starting a bot: the sub-account and its key, sent with the strategy in one
 * request. The API checks the key with the exchange and refuses one that can withdraw, and stores
 * the bot and its sub-account together or not at all - so a failure leaves nothing behind, and the
 * form keeps what was typed for another try. It collects the four values and the tick on the risk
 * disclosure, which the API checks again and records for the bot that is started.
 */
export const StartBotForm = ({
  botId,
  exchange,
  mode,
  network,
  onBusyChange,
}: StartBotFormProps) => {
  const client = useBotsClient();
  const navigate = useNavigate();

  return (
    <AccountKeyForm
      submitLabel="חיבור והתחלת מסחר"
      requireRisk
      requireProof={network === 'mainnet'}
      onBusyChange={onBusyChange}
      onSubmit={async (values, proof) => {
        const connection = await client.createConnection({
          botId,
          exchange,
          mode,
          // Play money names no network, as it always did: only the real exchange is asked for by name, with the proof in the same request.
          ...(network === 'mainnet' && proof !== undefined ? { network, ...proof } : {}),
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
