import { buildAlertMessage } from '@app/shared';
import { CopyButton } from '../ui/buttons/CopyButton.js';

export interface AlertMessageBoxProps {
  /** The strategy's key: what TradingView sends to say which strategy an alert is for. */
  readonly strategyKey: string;
  /** The webhook secret, which the message carries. Held in props only: nothing here is stored (iron rule S9). */
  readonly secret: string;
  /** What is copied, for the copy button's name (the page has the secret's copy button too). */
  readonly copySubject: string;
}

/**
 * The message the operator pastes into TradingView's alert: the JSON that `@app/shared` builds from the same schema the intake
 * accepts, with the strategy's key and secret inside and TradingView's own placeholders for the rest. Left to right, wrapped
 * (it never widens the page), and one copy button beside it, like the secret's own box.
 */
export const AlertMessageBox = ({ strategyKey, secret, copySubject }: AlertMessageBoxProps) => {
  const message = buildAlertMessage(strategyKey, secret);
  return (
    <div className="flex flex-wrap items-start gap-3">
      <pre
        dir="ltr"
        className="min-w-0 flex-[1_1_16rem] select-all overflow-hidden whitespace-pre-wrap break-all rounded-alert border border-line bg-surface-2 px-4 py-2.5 text-start font-mono text-label"
      >
        {message}
      </pre>
      <CopyButton value={message} subject={copySubject} />
    </div>
  );
};
