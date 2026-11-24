import { ProposalModel } from '../proposal.model.js';
import { toProposalView } from '../proposal.helpers.js';
import type { ProposalService } from '../proposal.types.js';

/** How many waiting proposals one answer holds: a person has at most one waiting proposal per bot, so this is a number of bots. */
const LIST_LIMIT = 100;

/** The waiting proposals of one person: the owner is in the filter itself, so another person's rows never match. */
export const createListProposals =
  (now: () => Date): ProposalService['list'] =>
  async (userId, query) => {
    const rows = await ProposalModel.find({
      userId,
      state: 'waiting',
      ...(query.connectionId === undefined ? {} : { connectionId: query.connectionId }),
    })
      .sort({ signalReceivedAt: -1, _id: -1 })
      .limit(LIST_LIMIT)
      .lean();
    const at = now();
    return rows.map((row) => toProposalView(row, at));
  };
