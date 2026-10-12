import { z } from 'zod';

/** A device is the family of one sign-in (`randomUUID()` when the session is issued). */
const FAMILY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const endDeviceSchema = z.object({ id: z.string().regex(FAMILY_ID_PATTERN) }).strict();
export type EndDeviceInput = z.infer<typeof endDeviceSchema>;
