import type { Env } from '../../../platform/env.js';
import { BotModel, ConnectionModel, UserModel } from '../../../platform/db/models.js';
import type { AuditService } from '../../audit/audit.service.js';

/** Why the helper must not run here: `production`, or a machine that is not on the Binance testnet. Null means it may run. */
export const developmentOnlyProblem = (env: Env): 'production' | 'not_testnet' | null => {
  if (env.NODE_ENV === 'production') return 'production';
  if (env.BINANCE_NETWORK !== 'testnet') return 'not_testnet';
  return null;
};

export type MarkResult =
  | 'marked'
  | 'already_auto'
  | 'user_not_found'
  | 'strategy_not_found'
  | 'bot_not_found'
  /** The bot is on the REAL market: this helper skips the password and the code, and real money is never made automatic without them. */
  | 'real_money_bot';

/**
 * A DEVELOPMENT helper (`pnpm bot:auto`): makes one person's bot on one strategy automatic WITHOUT the password or the code that
 * `PUT /api/connections/:id/mode` asks for, so a walk on the testnet needs no sign-in. It is not a way the product changes a mode, and
 * `developmentOnlyProblem` keeps it out of production. The change is on the record.
 */
export const markBotAuto = async ({
  email,
  strategyKey,
  audit,
}: {
  email: string;
  strategyKey: string;
  audit: AuditService;
}): Promise<MarkResult> => {
  const user = await UserModel.findOne({ email: email.trim().toLowerCase() }).select('_id').lean();
  if (user === null) return 'user_not_found';
  const strategy = await BotModel.findOne({ key: strategyKey.trim() }).select('_id').lean();
  if (strategy === null) return 'strategy_not_found';

  const bot = await ConnectionModel.findOne({ userId: user._id, botId: strategy._id })
    .select('mode account.network')
    .lean();
  if (bot === null) return 'bot_not_found';
  if (bot.account.network === 'mainnet') return 'real_money_bot';
  if (bot.mode === 'auto') return 'already_auto';

  await ConnectionModel.updateOne({ _id: bot._id }, { $set: { mode: 'auto' } });
  await audit.recordStrict({
    action: 'connection.mode_change',
    targetType: 'connection',
    targetId: bot._id.toString(),
    metadata: { from: bot.mode ?? null, to: 'auto', via: 'development_script' },
  });
  return 'marked';
};
