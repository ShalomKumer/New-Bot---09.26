import { Types } from 'mongoose';
import { NotFoundError } from '../../../platform/http/errors.js';
import { ProposalModel } from '../../../platform/db/models.js';
import type { AuditService } from '../../audit/audit.service.js';
import { NOT_FOUND_MESSAGE } from '../connection.constants.js';
import { ConnectionModel } from '../connection.model.js';
import type { ConnectionService } from '../connection.types.js';

export interface RemoveConnectionDependencies {
  readonly audit: AuditService;
}

/** Deletes the bot with its sub-account and keys in one delete, which frees the sub-account to be connected again, and the proposals it was offered. */
export const createRemoveConnection =
  ({ audit }: RemoveConnectionDependencies): ConnectionService['remove'] =>
  async (id, userId, meta) => {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);
    // The sub-account and its keys live inside the bot: they go in this same delete, and the
    // sub-account is free to be connected again.
    const connection = await ConnectionModel.findOneAndDelete({ _id: id, userId });
    if (connection === null) throw new NotFoundError(NOT_FOUND_MESSAGE);
    // What a manual bot was offered goes with it (docs/engine.md, "Manual mode"); the worker's cleanup is the net for a proposal made in the same moment.
    await ProposalModel.deleteMany({ connectionId: connection._id });

    audit.record({
      action: 'connection.delete',
      actorUserId: userId,
      targetType: 'connection',
      targetId: connection._id.toString(),
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  };
