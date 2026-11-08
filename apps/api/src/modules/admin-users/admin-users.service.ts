import { createAuditService } from '../audit/audit.service.js';
import type { AdminUsersDependencies, AdminUsersService } from './admin-users.types.js';
import { createListUsers } from './use-cases/list-users.js';
import { createViewUser } from './use-cases/view-user.js';

// What the rest of the code imports from here. The pieces live in their own files (`admin-users.constants.ts`,
// `.projection.ts`, `.types.ts`, `.helpers.ts`, `use-cases/`); this file stays the one door and builds the service.
export { USER_PROJECTION } from './admin-users.projection.js';
export type {
  AdminBotRow,
  AdminConsentRow,
  AdminEventRow,
  AdminUserDetail,
  AdminUserList,
  AdminUsersDependencies,
  AdminUsersService,
  AdminUserSummary,
} from './admin-users.types.js';

/** Builds the operator's window on the people from its two use cases. */
export const createAdminUsersService = ({ logger }: AdminUsersDependencies): AdminUsersService => {
  const audit = createAuditService(logger);

  return {
    list: createListUsers({ audit }),
    get: createViewUser({ audit }),
  };
};
