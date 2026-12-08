import type { ExchangeId } from '@app/shared';
import { Types } from 'mongoose';
import { ConflictError, NotFoundError } from '../../../platform/http/errors.js';
import type { AuditService } from '../../audit/audit.service.js';
import { NOT_FOUND_MESSAGE } from '../bot.constants.js';
import { definedFieldsOf } from '../bot.helpers.js';
import { BotModel } from '../bot.model.js';
import type { BotService } from '../bot.types.js';
import type { UpdateBotInput } from '../bot.schemas.js';
import type { CheckSymbol } from '../symbol-check/symbol-check.js';

export interface UpdateBotDependencies {
  readonly audit: AuditService;
  readonly checkSymbol: CheckSymbol;
}

/**
 * Asks the exchange only when what has to trade the pair changes: a new pair, or an exchange added to the strategy. The panel
 * sends the pair with every save, and an edit of a description must not need the exchange. A strategy that is missing or
 * retired is left to the write, which refuses it.
 */
const checkChangedMarket = async (
  checkSymbol: CheckSymbol,
  id: string,
  input: UpdateBotInput,
): Promise<void> => {
  if (input.symbol === undefined && input.supportedExchanges === undefined) return;
  const current = await BotModel.findOne({ _id: id, status: { $ne: 'retired' } })
    .select('symbol supportedExchanges')
    .lean();
  if (current === null) return;

  const stored = current.supportedExchanges as ExchangeId[];
  const symbol = input.symbol ?? current.symbol;
  const exchanges = input.supportedExchanges ?? stored;
  const exchangeAdded = exchanges.some((exchange) => !stored.includes(exchange));
  if (symbol === current.symbol && !exchangeAdded) return;
  await checkSymbol(symbol, exchanges);
};

/** Edits the fields the admin sent. A retired strategy can no longer be edited: it is refused, not skipped. */
export const createUpdateBot =
  ({ audit, checkSymbol }: UpdateBotDependencies): BotService['update'] =>
  async (id, input, adminId, meta) => {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);
    await checkChangedMarket(checkSymbol, id, input);

    const bot = await BotModel.findOneAndUpdate(
      { _id: id, status: { $ne: 'retired' } },
      { $set: definedFieldsOf(input) },
      { returnDocument: 'after' },
    );
    if (bot === null) {
      const stillExists = await BotModel.exists({ _id: id });
      throw stillExists !== null
        ? new ConflictError('A retired bot can no longer be edited', 'BOT_RETIRED')
        : new NotFoundError(NOT_FOUND_MESSAGE);
    }

    audit.record({
      action: 'bot.update',
      actorUserId: adminId,
      targetType: 'bot',
      targetId: bot._id.toString(),
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return bot;
  };
