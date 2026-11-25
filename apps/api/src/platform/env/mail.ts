import type { Env } from './schema.js';

/** What the SES mailer needs: the sender's address, the region and the key of the IAM user that may send mail. */
export interface SesConfig {
  readonly from: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

/** The SES settings, or null when no mail provider is configured (development: the mails are written to the log). */
export const sesConfig = (env: Env): SesConfig | null => {
  if (
    env.MAIL_FROM === undefined ||
    env.SES_REGION === undefined ||
    env.SES_ACCESS_KEY_ID === undefined ||
    env.SES_SECRET_ACCESS_KEY === undefined
  ) {
    return null;
  }
  return {
    from: env.MAIL_FROM,
    region: env.SES_REGION,
    accessKeyId: env.SES_ACCESS_KEY_ID,
    secretAccessKey: env.SES_SECRET_ACCESS_KEY,
  };
};
