import { useId } from 'react';
import type { BotNumbersEntry } from '@app/shared';
import type { AdminBotRow } from '../../../api/adminUsersClient.js';
import { CARD_HEADING } from '../../../dna/ui/headingStyles.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { NETWORK_WORDS } from '../../../lib/bot-numbers/numbersWords.js';
import {
  OPERATOR_BOT_NOT_LISTED,
  operatorBotListLabel,
} from '../../../lib/bot-numbers/operatorWords.js';
import { BotNumberCards } from '../../../trading/numbers/BotNumberCards.js';
import { NumbersNotes } from '../../../trading/numbers/NumbersNotes.js';

/**
 * One bot's numbers for the operator: its name (the strategy and the sub-account, so two bots of one strategy are told apart), the network it
 * is on, the four cards the person sees, and what qualifies them. A bot that is not among the listed ones (the list shows the newest) is
 * named by the end of its id. A bot that is not running says so in its balance, as it does to the person.
 */
export const PersonBotNumbers = ({
  entry,
  bot,
}: {
  readonly entry: BotNumbersEntry;
  /** The bot's row in the person's list, when it is there. */
  readonly bot: AdminBotRow | undefined;
}) => {
  const headingId = useId();
  const noticeId = `operator-numbers-unconfirmed-${entry.connectionId}`;
  const name =
    bot === undefined
      ? `${OPERATOR_BOT_NOT_LISTED} · ${entry.connectionId.slice(-6)}`
      : `${bot.strategyName ?? 'אסטרטגיה לא ידועה'} · ${bot.accountLabel}`;
  const { numbers } = entry;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className={CARD_HEADING}>
        <bdi>{name}</bdi>
      </h3>
      <div>
        <Flag kind={numbers.network === 'mainnet' ? 'notice' : 'quiet'}>
          {NETWORK_WORDS[numbers.network]}
        </Flag>
      </div>
      <BotNumberCards
        numbers={numbers}
        running={bot?.status === 'active'}
        noticeId={noticeId}
        label={operatorBotListLabel(name)}
      />
      <NumbersNotes numbers={numbers} noticeId={noticeId} asOf={null} />
    </section>
  );
};
