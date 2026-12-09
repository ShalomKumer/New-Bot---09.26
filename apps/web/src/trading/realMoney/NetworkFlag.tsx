import type { ExchangeNetwork } from '@app/shared';
import { Flag } from '../../dna/ui/feedback/Flag.js';
import { REAL_MONEY_SIGN } from './realMoneyWords.js';

/**
 * The sign on a bot that trades on the real exchange, in the row of the list and at the top of the bot's page: the words "כסף אמיתי" in
 * the notice flag. A bot on play money has none - that is how every bot looked before the real exchange was open. Money: no character and
 * no sticker, and never a colour alone (the words are the sign).
 */
export const NetworkFlag = ({ network }: { readonly network: ExchangeNetwork }) =>
  network === 'mainnet' ? <Flag kind="notice">{REAL_MONEY_SIGN}</Flag> : null;
