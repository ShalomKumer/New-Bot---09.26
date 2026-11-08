import { Types } from 'mongoose';
import { NotFoundError } from '../../../platform/http/errors.js';
import type { AuditService } from '../../audit/audit.service.js';
import { NOT_FOUND_MESSAGE } from '../connection.constants.js';
import { viewOf } from '../connection.helpers.js';
import { ConnectionModel } from '../connection.model.js';
import type { ConnectionService } from '../connection.types.js';

export interface RenameAccountDependencies {
  readonly audit: AuditService;
}

/** Changes the label of the bot's account; the owner is part of the filter, so it is never someone else's. */
export const createRenameAccount =
  ({ audit }: RenameAccountDependencies): ConnectionService['renameAccount'] =>
  async (id, input, userId, meta) => {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);
    const connection = await ConnectionModel.findOneAndUpdate(
      { _id: id, userId },
      { $set: { 'account.label': input.label } },
      { returnDocument: 'after' },
    );
    if (connection === null) throw new NotFoundError(NOT_FOUND_MESSAGE);

    audit.record({
      action: 'connection.account_rename',
      actorUserId: userId,
      targetType: 'connection',
      targetId: connection._id.toString(),
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return viewOf(connection);
  };
