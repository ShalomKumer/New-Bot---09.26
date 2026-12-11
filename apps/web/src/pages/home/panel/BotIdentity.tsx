import { EXCHANGE_NAMES } from '@app/shared';
import type { Connection } from '../../../api/botsClient.js';
import { useWaitingDecisions } from '../../../contexts/WaitingDecisionsContext.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { Num } from '../../../dna/ui/Num.js';
import { UNKNOWN_STRATEGY_NAME } from '../../../lib/bots/botWords.js';
import { HELD_FLAG } from '../../../lib/bots/heldOrderWords.js';
import { MODE_WORDS } from '../../../lib/bots/modeWords.js';
import { WAITING_FLAG } from '../../../lib/bots/proposalWords.js';

/**
 * Who a bot is, wherever the home shows one (a row of the table, a card on a phone): the strategy's name, "ETHUSDT · 4h · Binance · <the
 * sub-account's label>" with the pair and the timeframe set apart left to right, "manual" for a manual bot, and the flags of a proposal or an
 * order that waits for the person's decision - a decision that waits is never hidden by the layout. `title` is the element of the name: a
 * heading in a card, plain text in a row of a table (which has its row header).
 */
export const BotIdentity = ({
  connection,
  title: Title,
}: {
  readonly connection: Connection;
  readonly title: 'h3' | 'span';
}) => {
  const name = connection.bot?.name ?? UNKNOWN_STRATEGY_NAME;
  const { exchange, label } = connection.account;
  const { proposalBotIds, heldBotIds } = useWaitingDecisions();
  const proposalWaits = proposalBotIds.has(connection.id);
  const orderWaits = heldBotIds.has(connection.id);

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Title className="text-field font-semibold">{name}</Title>
      <span className="text-small font-normal text-muted">
        {connection.bot !== null && (
          <>
            <Num>{connection.bot.symbol}</Num> · <Num>{connection.bot.timeframe}</Num> ·{' '}
          </>
        )}
        {EXCHANGE_NAMES[exchange]} · {label}
        {connection.mode === 'manual' && <> · {MODE_WORDS.manual}</>}
      </span>
      {(proposalWaits || orderWaits) && (
        <span className="flex flex-wrap gap-2">
          {proposalWaits && <Flag kind="notice">{WAITING_FLAG}</Flag>}
          {orderWaits && <Flag kind="notice">{HELD_FLAG}</Flag>}
        </span>
      )}
    </div>
  );
};
