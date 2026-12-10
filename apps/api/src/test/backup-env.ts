/**
 * The five settings of the daily second copy (docs/database.md, "Backups") for a test that builds a PRODUCTION environment, which asks for
 * them. The access key is AWS's own documentation example and the bucket does not exist; the recipient is the public half of an age pair made
 * for this purpose whose private half was thrown away - none of them opens anything.
 */
export const TEST_BACKUP_SETTINGS = {
  BACKUP_S3_BUCKET: 'skm-backups-test',
  BACKUP_S3_REGION: 'eu-central-1',
  BACKUP_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
  BACKUP_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
  BACKUP_AGE_RECIPIENT: 'age12lxngk4tgpl4g7m0rkrn0ggntcq9tr7u3rv548udec8vnz9gz5ts8002nu',
} satisfies NodeJS.ProcessEnv;
