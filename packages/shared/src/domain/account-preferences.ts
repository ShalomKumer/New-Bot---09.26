import { z } from 'zod';

/**
 * What a person can switch about how the site shows their own account (2026-12-10). Today one thing: whether the amounts of money are hidden
 * behind dots. It is a display choice and changes nothing the site or an exchange does; it is kept on the account so that it follows the
 * person to every device, because the web app keeps nothing on a device but the theme (iron rule 30).
 */
export const updatePreferencesSchema = z.object({ hideAmounts: z.boolean() }).strict();
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;
