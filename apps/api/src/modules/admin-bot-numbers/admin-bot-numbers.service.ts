import type { PersonNumbers } from '@app/shared';
import type { Logger } from '../../platform/logger.js';
import { NotFoundError } from '../../platform/http/errors.js';
import { OBJECT_ID_PATTERN } from '../admin-users/admin-users.schemas.js';
import { createAuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../auth/auth.types.js';
import {
  createBotNumbersService,
  type BotNumbersService,
} from '../bot-numbers/bot-numbers.service.js';
import { UserModel } from '../users/user.model.js';

/** The operator's window on the numbers of one person's bots. */
export interface AdminBotNumbersService {
  /**
   * The numbers of every bot of one person, exactly as the person sees them. The look is written to the security log under the admin, with the
   * person as its subject, BEFORE it is answered and awaited: a look that cannot be recorded does not happen. A miss is a look too.
   */
  ofPerson(adminId: string, userId: string, meta: RequestMeta): Promise<PersonNumbers>;
}

export interface AdminBotNumbersDependencies {
  readonly logger: Logger;
  /** What reads the numbers; the one the person's own page reads through, so the operator never sees a number the person does not. */
  readonly numbers?: BotNumbersService;
}

/** Builds the operator's window on the numbers of a person's bots. */
export const createAdminBotNumbersService = ({
  logger,
  numbers = createBotNumbersService(),
}: AdminBotNumbersDependencies): AdminBotNumbersService => {
  const audit = createAuditService(logger);

  return {
    ofPerson: async (adminId, id, meta) => {
      const wanted = id.toLowerCase();
      const isId = OBJECT_ID_PATTERN.test(wanted);
      // A miss is recorded the same way before it is answered. Only an id of the right shape is written down: the rest is whatever was typed in the URL.
      const missing = async (): Promise<never> => {
        await audit.recordStrict({
          action: 'admin.bot_numbers',
          outcome: 'failure',
          actorUserId: adminId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          ...(isId ? { targetType: 'user', targetId: wanted } : {}),
          metadata: { reason: 'not_found' },
        });
        throw new NotFoundError('User not found');
      };
      if (!isId) return missing();
      if ((await UserModel.exists({ _id: wanted })) === null) return missing();

      await audit.recordStrict({
        action: 'admin.bot_numbers',
        actorUserId: adminId,
        targetType: 'user',
        targetId: wanted,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return numbers.forPerson(wanted);
    },
  };
};
