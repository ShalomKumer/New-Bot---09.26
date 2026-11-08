import { CURRENT_LEGAL_VERSIONS } from '@app/shared';
import { createAuditService } from '../audit/audit.service.js';
import { legalPendingOf } from '../legal/legal-state.js';
import { documentsOf } from './admin-consents.helpers.js';
import { accountGroups, botsByRisk, withoutProof } from './admin-consents.queries.js';
import type { AdminConsentsDependencies, AdminConsentsService } from './admin-consents.types.js';

// What the rest of the code imports from here. The pieces live in their own files (`admin-consents.types.ts`,
// `.helpers.ts`, `.queries.ts`); this file stays the one door and keeps the factory with `report`.
export type {
  AdminConsentsDependencies,
  AdminConsentsService,
  BotRiskCounts,
  ConsentsReport,
  DocumentCounts,
} from './admin-consents.types.js';

/** Builds the consents report: the queries and the helpers do the counting, the look is recorded before it is answered. */
export const createAdminConsentsService = ({
  logger,
}: AdminConsentsDependencies): AdminConsentsService => {
  const audit = createAuditService(logger);

  return {
    async report(adminId, meta) {
      const [groups, bots, accountsWithoutProof] = await Promise.all([
        accountGroups(),
        botsByRisk(),
        withoutProof(),
      ]);
      let total = 0;
      let open = 0;
      for (const { _id, count } of groups) {
        total += count;
        // The gate's own rule (`requireLegalConsent`), not a copy of it that could drift.
        if (
          legalPendingOf({ termsVersion: _id.terms ?? null, privacyVersion: _id.privacy ?? null })
            .length === 0
        )
          open += count;
      }

      // Written BEFORE the answer, and awaited: a look that cannot be recorded does not happen.
      await audit.recordStrict({
        action: 'admin.consents_report',
        actorUserId: adminId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { accounts: total, closed: total - open },
      });
      return {
        current: {
          terms: CURRENT_LEGAL_VERSIONS.terms,
          privacy: CURRENT_LEGAL_VERSIONS.privacy,
          risk: CURRENT_LEGAL_VERSIONS.risk,
        },
        accounts: { total, open, closed: total - open },
        documents: documentsOf(groups),
        bots,
        evidence: { accountsWithoutProof },
      };
    },
  };
};
