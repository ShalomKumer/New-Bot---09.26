import {
  ExchangeAdapterError,
  type ExchangeAdapter,
  type ExchangeCredentials,
} from '../exchanges/adapter.js';
import type { KeyRestrictions } from '../exchanges/binance/binance-key-restrictions.js';

/** How the look at a real key ended: the site would keep it, would refuse it (and why), or the exchange could not be asked. */
export type KeyReportOutcome = 'would_keep' | 'would_refuse' | 'could_not_ask';

export interface KeyReportResult {
  readonly outcome: KeyReportOutcome;
  /** Why the site would refuse the key, in our words, one for each thing that is wrong with it. */
  readonly problems: readonly string[];
}

export interface KeyReportDependencies {
  /** The adapter of the REAL market. */
  readonly adapter: ExchangeAdapter;
  /** What the key itself may do, read the way the adapter reads it. */
  readonly readRestrictions: () => Promise<KeyRestrictions>;
  readonly credentials: ExchangeCredentials;
  /** The symbol the owner will trade, to see what a buy would spend and what the exchange asks of it. */
  readonly symbol: string;
  /** Where the report is written: only our own words, names of permissions and numbers - never a key, a secret or the exchange's text. */
  readonly log: (line: string) => void;
}

/** What a failure to ask says, in our words only. */
const describeFailure = (error: unknown): string => {
  if (error instanceof ExchangeAdapterError) {
    if (error.reason === 'invalid_credentials') {
      return 'the exchange did not accept the key (a key of another market, a wrong secret, or a key locked to other addresses than the one this machine calls from)';
    }
    if (error.reason === 'unreachable') return 'the exchange could not be reached just now';
    return 'the exchange answered with something that could not be read';
  }
  return 'an error that does not come from the adapter';
};

const list = (names: readonly string[]): string => (names.length === 0 ? 'none' : names.join(', '));

/**
 * A look at a real key, before any alert exists (`live-check.js`, run on the server): what the site would make of it, in the words of the
 * rules - the same adapter and the same reading of the key's permissions that start a bot - and what a bot would find in the account. It
 * ASKS and never sends: no order, no transfer, nothing written. The owner runs it with their own key; it prints no key, no secret, no text
 * of the exchange's, and the names it prints are the names of permission fields of a known shape.
 */
export const reportLiveKey = async ({
  adapter,
  readRestrictions,
  credentials,
  symbol,
  log,
}: KeyReportDependencies): Promise<KeyReportResult> => {
  let info;
  let restrictions: KeyRestrictions;
  try {
    info = await adapter.verifyApiKey(credentials);
    restrictions = await readRestrictions();
  } catch (error) {
    log(`The key could not be looked at: ${describeFailure(error)}.`);
    return { outcome: 'could_not_ask', problems: [] };
  }

  log('The exchange accepted the key.');
  log(`Account number at the exchange (compare it with your own page there): ${info.accountId}`);
  log(`Locked to an address: ${restrictions.ipLocked ? 'yes' : 'NO'}`);
  log(`May trade on the spot market: ${restrictions.spotTrading ? 'yes' : 'NO'}`);
  log(`Permissions that can move money: ${list(restrictions.movesFunds)}`);
  log(`Other permissions beyond spot trading: ${list(restrictions.tooBroad)}`);

  const problems: string[] = [];
  if (restrictions.movesFunds.length > 0) problems.push('the key can move money out');
  if (restrictions.tooBroad.length > 0) problems.push('the key can do more than spot trading');
  if (!restrictions.ipLocked) problems.push('the key is not locked to an address');
  if (!info.canTrade) problems.push('the key or the account cannot trade on the spot market');

  // What a bot would find: the symbol's rules, and the balance of the two assets it uses. Asked only; a failure here is said, not hidden.
  try {
    const rules = await adapter.getSymbolRules(symbol);
    if (rules === null) {
      log(`The exchange does not list ${symbol}.`);
    } else {
      log(
        `${symbol}: ${rules.tradable ? 'trades now' : 'does NOT trade now'}; the least a buy may spend is ${rules.minQuoteAmount} ${rules.quoteAsset}.`,
      );
      const quote = await adapter.getFreeBalance(credentials, rules.quoteAsset);
      const base = await adapter.getFreeBalance(credentials, rules.baseAsset);
      log(`Free ${rules.quoteAsset} (every buy would spend all of it): ${quote}`);
      log(`Free ${rules.baseAsset} (every sell would sell all of it): ${base}`);
    }
  } catch (error) {
    log(`The symbol and the balance could not be read: ${describeFailure(error)}.`);
  }

  if (problems.length === 0) {
    log('The site WOULD keep this key.');
  } else {
    log(`The site would REFUSE this key: ${problems.join('; ')}.`);
  }
  log('Nothing was bought or sold.');
  return { outcome: problems.length === 0 ? 'would_keep' : 'would_refuse', problems };
};
