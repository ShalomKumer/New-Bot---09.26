import { Link } from 'react-router';
import { useFocusOnMount } from '../../hooks/useFocusOnMount.js';
import { PageShell } from '../../dna/shell/PageShell.js';
import { AlertMessageBox } from '../../dna/trading/AlertMessageBox.js';
import { SecretBox } from '../../dna/trading/SecretBox.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { SeriousNote } from '../../dna/ui/feedback/SeriousNote.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import {
  CREATED_NOTE,
  CREATED_SECRET_TITLE,
  CREATED_TITLE,
  GO_TO_STRATEGY,
} from './createContent.js';
import {
  ALERT_MESSAGE_HINT,
  ALERT_MESSAGE_SECRET_WARNING,
  ALERT_MESSAGE_TITLE,
  COPY_SUBJECT_MESSAGE,
  COPY_SUBJECT_SECRET,
  SECRET_ONCE,
} from './panelContent.js';

export interface StrategyCreatedProps {
  readonly id: string;
  /** The strategy's key, which the alert message carries. */
  readonly strategyKey: string;
  /** The webhook secret the server made: shown here once and kept nowhere else. */
  readonly webhookSecret: string;
}

/**
 * What the operator sees after a strategy is made (docs/design/trading.md, round 4): that it is a draft, the webhook secret once, in the
 * serious zone's mark, with a button that copies it, the message to paste in TradingView's alert (it carries the key and the secret) with
 * its own copy button, and the one orange button to the strategy's page. The heading takes the focus, because the form that was pressed
 * is gone.
 */
export const StrategyCreated = ({ id, strategyKey, webhookSecret }: StrategyCreatedProps) => {
  const heading = useFocusOnMount<HTMLHeadingElement>();

  return (
    <PageShell title={CREATED_TITLE}>
      <div className="flex w-full max-w-3xl flex-col gap-6 pb-8">
        <h1 ref={heading} tabIndex={-1} className="font-display text-display outline-none">
          {CREATED_TITLE}
        </h1>
        <Card>
          <Alert tone="success">{CREATED_NOTE}</Alert>
          <SeriousNote>
            <div className="flex flex-col gap-2">
              <p className="font-semibold">{CREATED_SECRET_TITLE}</p>
              <p>{SECRET_ONCE}</p>
              <SecretBox secret={webhookSecret} copySubject={COPY_SUBJECT_SECRET} />
              <p className="mt-2 font-semibold">{ALERT_MESSAGE_TITLE}</p>
              <p>{ALERT_MESSAGE_HINT}</p>
              <AlertMessageBox
                strategyKey={strategyKey}
                secret={webhookSecret}
                copySubject={COPY_SUBJECT_MESSAGE}
              />
              <p>{ALERT_MESSAGE_SECRET_WARNING}</p>
            </div>
          </SeriousNote>
          <Link
            to={`/strategies/${id}`}
            className={buttonClassName('primary', 'w-full sm:w-auto sm:self-start sm:px-12')}
          >
            {GO_TO_STRATEGY}
          </Link>
        </Card>
      </div>
    </PageShell>
  );
};
