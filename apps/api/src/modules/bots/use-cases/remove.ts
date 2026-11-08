import { Types } from 'mongoose';
import { ConflictError, NotFoundError } from '../../../platform/http/errors.js';
import type { AuditService } from '../../audit/audit.service.js';
import { NOT_FOUND_MESSAGE } from '../bot.constants.js';
import { BotModel } from '../bot.model.js';
import type { BotService } from '../bot.types.js';

export interface RemoveBotDependencies {
  readonly audit: AuditService;
}

/** Deletes a strategy that is still a draft; any other status is refused, a missing one is not found. */
export const createRemoveBot =
  ({ audit }: RemoveBotDependencies): BotService['remove'] =>
  async (id, adminId, meta) => {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);

    const bot = await BotModel.findOneAndDelete({ _id: id, status: 'draft' });
    if (bot === null) {
      const stillExists = await BotModel.exists({ _id: id });
      throw stillExists !== null
        ? new ConflictError('Only a draft bot can be deleted', 'BOT_NOT_DRAFT')
        : new NotFoundError(NOT_FOUND_MESSAGE);
    }

    audit.record({
      action: 'bot.delete',
      actorUserId: adminId,
      targetType: 'bot',
      targetId: id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  };
