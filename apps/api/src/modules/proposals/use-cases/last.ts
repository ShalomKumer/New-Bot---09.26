import { NotFoundError } from '../../../platform/http/errors.js';
import { ConnectionModel, OrderModel } from '../../../platform/db/models.js';
import { toProposalView } from '../proposal.helpers.js';
import { ProposalModel } from '../proposal.model.js';
import type { ProposalService } from '../proposal.types.js';

/** How far back "the last decision" looks: what the person did a day ago is history, and the history is stage 6. */
export const LAST_DECISION_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * The last decision about one bot, for the page that shows an approval's outcome. The bot must be the caller's own (another's reads like a
 * missing one); the proposal is the newest that is no longer waiting, decided within the window, and only an APPROVED one has an order.
 * The order is read for three fields (its status, why it was skipped, the kind of its failure): the exchange's text and answer, the
 * amounts and the ids are not even selected.
 */
export const createLastProposal =
  (now: () => Date): ProposalService['last'] =>
  async (userId, query) => {
    const bot = await ConnectionModel.exists({ _id: query.connectionId, userId });
    if (bot === null) throw new NotFoundError('Connection not found');

    const at = now();
    const row = await ProposalModel.findOne({
      userId,
      connectionId: query.connectionId,
      state: { $ne: 'waiting' },
      decidedAt: { $gte: new Date(at.getTime() - LAST_DECISION_WINDOW_MS) },
    })
      .sort({ decidedAt: -1, _id: -1 })
      .lean();
    if (row === null) return null;

    const order =
      row.state === 'approved'
        ? await OrderModel.findOne({
            signalId: row.signalId,
            connectionId: row.connectionId,
            userId,
          })
            .select('status skipReason failureKind')
            .lean()
        : null;

    return {
      ...toProposalView(row, at),
      order:
        order === null
          ? null
          : {
              status: order.status as NonNullable<typeof order>['status'],
              skipReason: order.skipReason ?? null,
              failureKind: order.failureKind ?? null,
            },
    };
  };
