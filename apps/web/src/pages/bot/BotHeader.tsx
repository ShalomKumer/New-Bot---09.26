import { forwardRef } from 'react';
import { Link } from 'react-router';
import { EXCHANGE_NAMES } from '@app/shared';
import type { Connection } from '../../api/botsClient.js';
import { Num } from '../../dna/ui/Num.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { inlineLinkClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Flag } from '../../dna/ui/feedback/Flag.js';
import { botStateOf } from '../../lib/bots/botState.js';
import { UNKNOWN_STRATEGY_NAME } from '../../lib/bots/botWords.js';
import { MODE_CHANGE_LINK, modeWordsOf } from '../../lib/bots/modeWords.js';
import { BotStatePill } from '../../trading/BotStatePill.js';
import { NetworkFlag } from '../../trading/realMoney/NetworkFlag.js';
import { CRUMB, CRUMB_LABEL } from './botPageWords.js';

export interface BotHeaderProps {
  readonly connection: Connection;
  /** Opens the dialog that changes how the bot trades. */
  readonly onChangeMode: () => void;
}

/**
 * The top of the bot's page (docs/design/data-pages.md, "The bot page"): the way back, the strategy's name, the pair, the time frame, the
 * exchange and the sub-account, the two flags - what the bot is doing, and how it trades - and the link that changes the mode. The mode's
 * flag takes the focus when the mode has changed (the dialog's own focus goes back to the link that opened it, which is the wrong place
 * for what just happened), so it is a target with no tab stop of its own.
 */
export const BotHeader = forwardRef<HTMLSpanElement, BotHeaderProps>(
  ({ connection, onChangeMode }, modeFlag) => {
    const strategy = connection.bot;
    const { account } = connection;

    return (
      <header className="flex flex-col gap-3">
        <nav aria-label={CRUMB_LABEL}>
          <Link to="/bots" className={inlineLinkClassName}>
            {CRUMB}
          </Link>
        </nav>
        <h1 tabIndex={-1} className="font-display text-display outline-none">
          {strategy?.name ?? UNKNOWN_STRATEGY_NAME}
        </h1>
        <p className="text-muted">
          {strategy !== null && (
            <>
              <Num>{strategy.symbol}</Num> · <Num>{strategy.timeframe}</Num> ·{' '}
            </>
          )}
          {EXCHANGE_NAMES[account.exchange]} · {account.label}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <BotStatePill state={botStateOf(connection)} />
          <NetworkFlag network={account.network} />
          <span ref={modeFlag} tabIndex={-1} className="outline-none">
            <Flag kind="quiet">{modeWordsOf(connection.mode)}</Flag>
          </span>
          <TextButton onClick={onChangeMode}>{MODE_CHANGE_LINK}</TextButton>
        </div>
      </header>
    );
  },
);
BotHeader.displayName = 'BotHeader';
