import { Types } from 'mongoose';
import type { AuditService } from '../../audit/audit.service.js';
import { legalCurrentFilter, legalPendingFilter } from '../../legal/legal-state.js';
import { UserModel } from '../../users/user.model.js';
import { botCountsOf, escapeRegex, summaryOf } from '../admin-users.helpers.js';
import { USER_PROJECTION, type RawUser } from '../admin-users.projection.js';
import { OBJECT_ID_PATTERN, USERS_PAGE_SIZE } from '../admin-users.schemas.js';
import type { AdminUsersService } from '../admin-users.types.js';

export interface ListUsersDependencies {
  readonly audit: AuditService;
}

/**
 * One page of people, newest first. The search text is matched literally and is NOT written to the log; the look is
 * recorded BEFORE the answer and awaited, so a look that cannot be recorded does not happen.
 */
export const createListUsers =
  ({ audit }: ListUsersDependencies): AdminUsersService['list'] =>
  async (adminId, query, meta) => {
    const clauses: Record<string, unknown>[] = [];
    if (query.q !== undefined) {
      const byAddress = { email: { $regex: `^${escapeRegex(query.q)}` } };
      clauses.push(
        OBJECT_ID_PATTERN.test(query.q)
          ? { $or: [{ _id: new Types.ObjectId(query.q) }, byAddress] }
          : byAddress,
      );
    }
    if (query.status !== undefined) clauses.push({ status: query.status });
    if (query.legal !== undefined) {
      clauses.push(query.legal === 'pending' ? legalPendingFilter() : legalCurrentFilter());
      // The consents report does not count an account that is being deleted, so neither does this list
      // when asked about the documents: the number on the report and the people behind it are the same.
      clauses.push({ status: { $ne: 'closing' } });
    }
    if (query.cursor !== undefined)
      clauses.push({ _id: { $lt: new Types.ObjectId(query.cursor) } });

    // One more than a page, to know whether there is a next one.
    const found = await UserModel.aggregate<RawUser>([
      { $match: clauses.length === 0 ? {} : { $and: clauses } },
      { $sort: { _id: -1 } },
      { $limit: USERS_PAGE_SIZE + 1 },
      { $project: USER_PROJECTION },
    ]);
    const page = found.slice(0, USERS_PAGE_SIZE);
    const last = page.at(-1);
    const counts = await botCountsOf(page.map((row) => row._id));

    // What was typed in the search is NOT recorded: it is somebody's address, and the log is kept.
    // Written BEFORE the answer, and awaited: a look that cannot be recorded does not happen (the
    // data is dropped and the request fails), because the record is what makes a stolen admin
    // session visible afterwards.
    await audit.recordStrict({
      action: 'admin.users_list',
      actorUserId: adminId,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: {
        searched: query.q !== undefined,
        status: query.status ?? null,
        legal: query.legal ?? null,
        returned: page.length,
      },
    });
    return {
      users: page.map((row) => summaryOf(row, counts.get(row._id.toString()) ?? 0)),
      nextCursor: found.length > USERS_PAGE_SIZE && last !== undefined ? last._id.toString() : null,
    };
  };
