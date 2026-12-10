import type { ExchangeNetwork } from '@app/shared';
import { createExchangeAdapterRegistry } from '../exchanges/adapter.js';
import { createRealMoneyGate } from '../modules/connections/network/real-money-gate.js';
import type { AuditEntry, AuditService } from '../modules/audit/audit.service.js';
import { fanOutSignal } from '../modules/engine/fan-out/fan-out-signal.js';
import { runOrders } from '../modules/engine/execution/run-orders.js';
import { reconcileWaiting } from '../modules/engine/outage/reconcile-waiting.js';
import { runOutageStage } from '../modules/engine/outage/run-outage.js';
import { ConnectionModel, OrderModel } from '../platform/db/models.js';
import { createLogger } from '../platform/logger.js';
import {
  seedBot,
  seedSignal,
  seedStrategy,
  seedUser,
  testEncryptionKey,
} from './engine-fixtures.js';
import { createFakeExchange } from './fake-exchange.js';
import { createTestEnv } from './helpers.js';

/** A site whose real exchange is closed (the kill switch): the testnet is the only market anything is sent to. */
export const NO_REAL_MONEY = createRealMoneyGate({ open: false });

/** A site whose real exchange is open to every person. */
export const OPEN_REAL_MONEY = createRealMoneyGate({ open: true });

/** The notice to an owner whose bot was stopped for its key, for a test that does not look at it. */
export const NO_KEY_NOTICE = (): Promise<void> => Promise.resolve();

/** The moment every scene starts at. A test moves the clock; it never waits. */
export const T0 = new Date('2026-06-01T12:00:00Z');

/**
 * What a test of the worker needs around a fake exchange: a clock it controls, a logger and an audit log it can read back, and a scene -
 * a strategy, a person with an automatic bot on it, a signal and the order its fan-out wrote. Call `reset()` before each test.
 */
export const createEngineHarness = () => {
  let clock = T0;
  const lines: string[] = [];
  const audits: AuditEntry[] = [];
  /** The bots whose owners were told that the bot was stopped for its key, in order. */
  const keyNotices: string[] = [];

  const logger = createLogger(createTestEnv({ LOG_LEVEL: 'debug' }), {
    write: (line: string) => void lines.push(line),
  });
  const audit: AuditService = {
    record: (entry) => void audits.push(entry),
    recordStrict: (entry) => {
      audits.push(entry);
      return Promise.resolve();
    },
  };
  const now = (): Date => clock;
  const notifyKeyRejected = (connectionId: { toString(): string }): Promise<void> => {
    keyNotices.push(connectionId.toString());
    return Promise.resolve();
  };

  /** A strategy, a person with an automatic bot on it (older than the signal), a signal, and the order its fan-out wrote. */
  const scene = async ({
    side = 'buy',
    balances,
    network = 'testnet',
  }: {
    side?: 'buy' | 'sell';
    balances?: Record<string, string>;
    /** The market the bot is on, and the one the fake exchange is the exchange of. */
    network?: ExchangeNetwork;
  } = {}) => {
    const exchange = createFakeExchange(balances, network, now);
    const strategy = await seedStrategy();
    // A person on the real market has two-factor on, as they had to have to connect the key (the worker asks it again before every send).
    const user = await seedUser(network === 'mainnet' ? { twoFactorEnabled: true } : {});
    const bot = await seedBot({
      userId: user._id,
      strategyId: strategy._id,
      createdAt: new Date(T0.getTime() - 3_600_000),
      account: { network },
    });
    const signal = await seedSignal(strategy._id, {
      action: side,
      receivedAt: new Date(T0.getTime() - 60_000),
      status: 'processing',
    });
    await fanOutSignal({ signal, now });
    const order = (await OrderModel.findOne({ signalId: signal._id }))!;
    const dependencies = {
      adapters: createExchangeAdapterRegistry([exchange.adapter]),
      encryptionKey: testEncryptionKey(),
      logger,
      audit,
      // The real exchange is open when the scene is of the real market: the gate has its own tests.
      realMoney: network === 'mainnet' ? OPEN_REAL_MONEY : NO_REAL_MONEY,
      now,
      notifyKeyRejected,
    };
    return {
      exchange,
      strategy,
      user,
      bot,
      signal,
      order,
      dependencies,
      /** The worker's work on orders in one tick: the markets that do not answer, the waiting orders that can no longer be traded, the orders. */
      run: async () => {
        await runOutageStage(dependencies);
        await reconcileWaiting(dependencies);
        return runOrders(dependencies);
      },
      /** The part of a tick about markets that do not answer: the check, and the recovery of one that answered. */
      outage: () => runOutageStage(dependencies),
      reload: () => OrderModel.findById(order._id).lean(),
      reloadBot: () => ConnectionModel.findById(bot._id).lean(),
    };
  };

  /** The state a crash leaves: the intent was written `secondsAgo` seconds before `T0`. */
  const sentLongAgo = (orderId: unknown, secondsAgo: number) =>
    OrderModel.updateOne(
      { _id: orderId },
      {
        status: 'submitted',
        submittedAt: new Date(T0.getTime() - secondsAgo * 1_000),
        attempts: 1,
        requestedQuoteQuantity: '100',
      },
    );

  return {
    scene,
    sentLongAgo,
    lines,
    audits,
    keyNotices,
    notifyKeyRejected,
    logger,
    audit,
    now,
    advance: (ms: number): void => {
      clock = new Date(clock.getTime() + ms);
    },
    setClock: (at: Date): void => {
      clock = at;
    },
    reset: (): void => {
      clock = T0;
      lines.length = 0;
      audits.length = 0;
      keyNotices.length = 0;
    },
  };
};
