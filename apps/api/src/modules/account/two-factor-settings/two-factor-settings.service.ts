import { createAuditService } from '../../audit/audit.service.js';
import { createRecorder, createTellTheOwner } from './two-factor-settings.helpers.js';
import type {
  TwoFactorSettingsDependencies,
  TwoFactorSettingsService,
} from './two-factor-settings.types.js';
import { createDisable } from './use-cases/disable.js';
import { createEnable } from './use-cases/enable.js';
import { createRegenerateBackupCodes } from './use-cases/regenerate-backup-codes.js';
import { createSetup } from './use-cases/setup.js';

// What the rest of the code imports from here. The pieces live in their own files (`two-factor-settings.constants.ts`,
// `.errors.ts`, `.types.ts`, `.helpers.ts`, `use-cases/`); this file stays the one door and builds the service from them.
export { SETUP_TTL_MINUTES, TWO_FACTOR_ISSUER } from './two-factor-settings.constants.js';
export {
  TwoFactorAlreadyOnError,
  TwoFactorNotOnError,
  TwoFactorSetupExpiredError,
} from './two-factor-settings.errors.js';
export type {
  BackupCodesResult,
  TwoFactorEnabledResult,
  TwoFactorSettingsDependencies,
  TwoFactorSettingsResult,
  TwoFactorSettingsService,
  TwoFactorSetup,
} from './two-factor-settings.types.js';

/** Builds the two-factor settings service from its four use cases, each given the few things it needs. */
export const createTwoFactorSettingsService = ({
  logger,
  mailer,
  sessions,
  twoFactor,
}: TwoFactorSettingsDependencies): TwoFactorSettingsService => {
  const audit = createAuditService(logger);
  const recorder = createRecorder({ audit });
  const tellTheOwner = createTellTheOwner({ logger, mailer });

  return {
    setup: createSetup({ audit, twoFactor, recorder, tellTheOwner }),
    enable: createEnable({ audit, twoFactor, sessions, recorder, tellTheOwner }),
    disable: createDisable({ audit, twoFactor, sessions, recorder, tellTheOwner }),
    regenerateBackupCodes: createRegenerateBackupCodes({
      audit,
      twoFactor,
      recorder,
      tellTheOwner,
    }),
  };
};
