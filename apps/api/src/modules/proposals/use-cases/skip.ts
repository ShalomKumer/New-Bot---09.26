import { Types, type QueryFilter } from 'mongoose';
import { NotFoundError } from '../../../platform/http/errors.js';
import type { AuditService } from '../../audit/audit.service.js';
import { ProposalNotRecordedError, proposalNotWaiting } from '../proposal.errors.js';
import { toProposalView } from '../proposal.helpers.js';
import { ProposalModel, type Proposal } from '../proposal.model.js';
import type { ProposalService } from '../proposal.types.js';

const NOT_FOUND_MESSAGE = 'Proposal not found';

export interface SkipDependencies {
  readonly audit: AuditService;
  readonly now: () => Date;
}

/**
 * Skips a waiting proposal: nothing is sent, and the bot waits for the next signal. One atomic update (`waiting` to `skipped`, by id AND owner),
 * written to the security log first like an approval. Always open: whoever declines new terms, or whose bot was just paused, can still say "no".
 */
export const createSkipProposal =
  ({ audit, now }: SkipDependencies): ProposalService['skip'] =>
  async (id, userId, meta) => {
    const entry = {
      actorUserId: userId,
      targetType: 'proposal' as const,
      targetId: id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    };
    const fail = (reason: string): void =>
      audit.record({ action: 'proposal.skip', outcome: 'failure', ...entry, metadata: { reason } });

    if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);
    const proposal = await ProposalModel.findOne({ _id: id, userId })
      .select('state connectionId side')
      .lean();
    if (proposal === null) throw new NotFoundError(NOT_FOUND_MESSAGE);
    if (proposal.state !== 'waiting') {
      fail('not_waiting');
      throw proposalNotWaiting();
    }

    try {
      await audit.recordStrict({
        action: 'proposal.skip',
        ...entry,
        metadata: { connectionId: proposal.connectionId.toString(), side: proposal.side },
      });
    } catch {
      throw new ProposalNotRecordedError();
    }

    const filter: QueryFilter<Proposal> = {
      _id: new Types.ObjectId(id),
      userId: new Types.ObjectId(userId),
      state: 'waiting',
    };
    const claimed = await ProposalModel.findOneAndUpdate(
      filter,
      [{ $set: { state: 'skipped', decidedAt: '$$NOW' } }],
      { returnDocument: 'after', updatePipeline: true },
    ).lean();
    if (claimed === null) {
      fail('not_waiting');
      throw proposalNotWaiting();
    }
    return toProposalView(claimed, now());
  };
