import { Types } from 'mongoose';
import { ConflictError, NotFoundError } from '../../../platform/http/errors.js';
import type { AuditService } from '../../audit/audit.service.js';
import { NOT_FOUND_MESSAGE } from '../bot.constants.js';
import { definedFieldsOf } from '../bot.helpers.js';
import { BotModel } from '../bot.model.js';
import type { BotService } from '../bot.types.js';

export interface UpdateBotDependencies {
  readonly audit: AuditService;
}

/** Edits the fields the admin sent. A retired strategy can no longer be edited: it is refused, not skipped. */
export const createUpdateBot =
  ({ audit }: UpdateBotDependencies): BotService['update'] =>
  async (id, input, adminId, meta) => {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);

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
