import type { Logger } from '../../platform/logger.js';
import type { AuditService } from '../audit/audit.service.js';
import type { ProposalService } from './proposal.types.js';
import { createApproveProposal } from './use-cases/approve.js';
import { createLastProposal } from './use-cases/last.js';
import { createListProposals } from './use-cases/list.js';
import { createSkipProposal } from './use-cases/skip.js';

export type { ProposalService } from './proposal.types.js';

/** Builds the service of a person's proposals from its use cases. The clock is injectable, so a test can say what time it is. */
export const createProposalService = ({
  logger,
  audit,
  now = () => new Date(),
}: {
  logger: Logger;
  audit: AuditService;
  now?: () => Date;
}): ProposalService => ({
  list: createListProposals(now),
  last: createLastProposal(now),
  approve: createApproveProposal({ audit, logger, now }),
  skip: createSkipProposal({ audit, now }),
});
