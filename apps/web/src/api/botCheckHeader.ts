import { BOT_CHECK_HEADER } from '@app/shared';

/**
 * The header that carries the proof of a public form (docs/bot-check.md), or nothing when the check is off and there is no proof.
 * It is a header and not a field, so no form's body changes.
 */
export const botCheckHeaders = (
  proof: string | undefined,
): Readonly<Record<string, string>> | undefined =>
  proof === undefined ? undefined : { [BOT_CHECK_HEADER]: proof };
