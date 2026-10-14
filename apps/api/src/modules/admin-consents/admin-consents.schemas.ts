import { z } from 'zod';

/** `GET /api/admin/consents` takes nothing: any parameter at all is refused. */
export const consentsReportQuerySchema = z.object({}).strict();
