import type { ExchangeNetwork } from './exchange.js';

/**
 * The numbers of a bot, as the API answers them (docs/engine.md, ADR-12). Every amount is a decimal string - signed where it can be a loss
 * ("-3.2") - and every amount names its own coin: nothing here is "in USDT" by assumption, and amounts of different coins or of
 * different networks are never added.
 *
 * A number that does not exist yet is `null`, never `0`: a bot that has not closed a sell has no result, and "no result yet" is not "a result of zero".
 */

/** An amount of one coin: the commissions taken in a coin the result is not counted in, or the quantity of a coin. */
export interface BotAssetAmount {
  readonly asset: string;
  readonly amount: string;
}

/**
 * How many orders of a bot ended each way. `unconfirmed` is its own count and never part of `didNotTrade`: such an order WAS sent and the site
 * never learned what happened, so it may have traded (ADR-9). Only `confirmedBuys` and `confirmedSells` are in the result.
 */
export interface BotTradeCounts {
  readonly confirmedBuys: number;
  readonly confirmedSells: number;
  readonly unconfirmed: number;
  /** Refused by the exchange, never sent, or skipped: nothing traded. */
  readonly didNotTrade: number;
  /** Not over: waiting for its turn, sent and not answered, or waiting for its owner. */
  readonly waiting: number;
}

/** What a bot's closed sells earned in one coin, after commissions. */
export interface BotQuoteResult {
  readonly quoteAsset: string;
  /** Signed: what the sells brought over what the coin they sold cost. `null` before the first closed sell. */
  readonly closedResult: string | null;
  /** How many sells the result is made of. */
  readonly closedSells: number;
}

/** What a bot bought and has not sold, on its present sub-account. */
export interface BotOpenPosition {
  readonly symbol: string;
  readonly baseAsset: string;
  readonly quoteAsset: string;
  readonly quantity: string;
  /** What the quantity cost, in the quote asset, commissions included. */
  readonly cost: string;
}

/** The numbers of one bot. */
export interface BotNumbers {
  /** The market the bot is on NOW: the numbers are of this network only, testnet and real money are never added. */
  readonly network: ExchangeNetwork;
  readonly trades: BotTradeCounts;
  readonly results: readonly BotQuoteResult[];
  /** Of the bot's present sub-account only; empty when it holds nothing it bought. */
  readonly openPositions: readonly BotOpenPosition[];
  /** Coin that was sold beyond what the bot recorded buying: shown apart and never part of a result. */
  readonly beyondRecorded: readonly BotAssetAmount[];
  /** Commissions taken in a coin that is neither of the symbol's two: not converted, so not in the result. */
  readonly commissionsLeftOut: readonly BotAssetAmount[];
  /** Confirmed orders the numbers could not use (from before the coins were recorded, or with an amount that cannot be read). */
  readonly ordersLeftOut: number;
}

/** One bot's numbers with the bot they belong to. */
export interface BotNumbersEntry {
  readonly connectionId: string;
  readonly numbers: BotNumbers;
}

/** The numbers of all of a person's bots on ONE network: the home's totals. Never mixed with another network. */
export interface NetworkTotals {
  readonly network: ExchangeNetwork;
  /** How many bots are on this network. */
  readonly bots: number;
  readonly trades: BotTradeCounts;
  /** One per coin: a result in one coin is never added to a result in another. */
  readonly results: readonly BotQuoteResult[];
  readonly beyondRecorded: readonly BotAssetAmount[];
  readonly commissionsLeftOut: readonly BotAssetAmount[];
  readonly ordersLeftOut: number;
}

/** The home's answer: one block per network the person has a bot on. */
export interface HomeTotals {
  readonly networks: readonly NetworkTotals[];
}

/** What the operator sees of one person: the same numbers the person sees, bot by bot, and the totals. */
export interface PersonNumbers {
  readonly bots: readonly BotNumbersEntry[];
  readonly totals: HomeTotals;
}
