import { Router, type RequestHandler } from 'express';
import { updatePreferencesSchema, type UpdatePreferencesInput } from '@app/shared';
import type { Env } from '../../platform/env.js';
import { currentUser } from '../../platform/http/request-helpers.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import {
  clearAllCookies,
  clearGrantCookie,
  grantCookieOf,
  refreshCookieOf,
  setAuthCookies,
} from '../auth/session/cookies.js';
import { authRateLimit as limiter } from '../auth/middleware/rate-limit.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import {
  addPasswordSchema,
  changePasswordSchema,
  confirmDeleteAccountSchema,
  confirmEmailChangeSchema,
  disableTwoFactorSchema,
  downloadDataExportSchema,
  enableTwoFactorSchema,
  endOtherSessionsSchema,
  regenerateBackupCodesSchema,
  requestDataExportSchema,
  requestDeleteAccountSchema,
  requestEmailChangeSchema,
  startTwoFactorSetupSchema,
  updateAccountSchema,
  type AddPasswordInput,
  type ChangePasswordInput,
  type ConfirmDeleteAccountInput,
  type ConfirmEmailChangeInput,
  type DisableTwoFactorInput,
  type DownloadDataExportInput,
  type EnableTwoFactorInput,
  type RegenerateBackupCodesInput,
  type RequestDataExportInput,
  type RequestDeleteAccountInput,
  type RequestEmailChangeInput,
  type StartTwoFactorSetupInput,
  type UpdateAccountInput,
} from './account.schemas.js';
import type { AccountService } from './account.service.js';
import type { AddPasswordService } from './add-password/add-password.service.js';
import type { DataExportService } from './data-export/data-export.service.js';
import {
  DeletionInProgressError,
  type DeleteAccountService,
} from './delete-account/delete-account.service.js';
import type { EmailChangeService } from './email-change/email-change.service.js';
import type { TwoFactorSettingsService } from './two-factor-settings/two-factor-settings.service.js';

export interface AccountRouterDependencies {
  readonly env: Env;
  readonly service: AccountService;
  readonly requireAuth: RequestHandler;
}

export interface AccountRouterWithTwoFactorDependencies extends AccountRouterDependencies {
  readonly twoFactor: TwoFactorSettingsService;
  readonly addPassword: AddPasswordService;
  readonly emailChange: EmailChangeService;
  readonly dataExport: DataExportService;
  readonly deleteAccount: DeleteAccountService;
}

/**
 * Mounted at `/api/account`. The signed-in user manages their own account here; there is no id in
 * any path - the account is always the one the session belongs to.
 */
export const createAccountRouter = ({
  env,
  service,
  twoFactor,
  addPassword,
  emailChange,
  dataExport,
  deleteAccount,
  requireAuth,
}: AccountRouterWithTwoFactorDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json(await service.get(currentUser(req).id));
  });

  router.patch(
    '/',
    limiter(env, 30, 15),
    requireJsonBody,
    validateBody(updateAccountSchema),
    async (req, res) => {
      const { displayName } = req.body as UpdateAccountInput;
      const user = await service.rename(currentUser(req).id, displayName, metaOf(req));
      res.json({ user });
    },
  );

  router.patch(
    '/preferences',
    limiter(env, 60, 15),
    requireJsonBody,
    validateBody(updatePreferencesSchema),
    async (req, res) => {
      const user = await service.setPreferences(
        currentUser(req).id,
        req.body as UpdatePreferencesInput,
      );
      res.json({ user });
    },
  );

  router.post(
    '/password',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(changePasswordSchema),
    async (req, res) => {
      const tokens = await service.changePassword(
        currentUser(req).id,
        req.body as ChangePasswordInput,
        metaOf(req),
      );
      // Every session ended with the old password - this browser gets a fresh one.
      setAuthCookies(res, env, tokens);
      res.json({ ok: true });
    },
  );

  // The first password of an account that signs in with Google only. Not the current password but
  // the grant cookie is the proof here (a Google round trip made for this account just now), and
  // like a password change it ends every session and gives this browser a fresh one.
  router.post(
    '/password/add',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(addPasswordSchema),
    async (req, res) => {
      const tokens = await addPassword.add(
        currentUser(req).id,
        grantCookieOf(req),
        (req.body as AddPasswordInput).newPassword,
        metaOf(req),
      );
      clearGrantCookie(res, env);
      setAuthCookies(res, env, tokens);
      res.json({ ok: true });
    },
  );

  // A new address for the account. The first route only emails a link to the NEW address; the second
  // redeems it and, like a password change, ends every session and gives this browser a fresh one.
  router.post(
    '/email',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(requestEmailChangeSchema),
    async (req, res) => {
      res.json(
        await emailChange.request(
          currentUser(req).id,
          req.body as RequestEmailChangeInput,
          metaOf(req),
        ),
      );
    },
  );

  router.post(
    '/email/confirm',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(confirmEmailChangeSchema),
    async (req, res) => {
      const { user, tokens } = await emailChange.confirm(
        currentUser(req).id,
        (req.body as ConfirmEmailChangeInput).token,
        metaOf(req),
      );
      setAuthCookies(res, env, tokens);
      res.json({ user });
    },
  );

  // A copy of the data the site holds about the account (docs/personal-data.md). The first route only
  // emails a single-use link to the account's own address; the second redeems it, builds the copy at
  // that moment and hands it out as a file. Nothing is stored, and nothing about the sessions changes.
  router.post(
    '/data-export',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(requestDataExportSchema),
    async (req, res) => {
      res.set('Cache-Control', 'no-store');
      res.json(
        await dataExport.request(
          currentUser(req).id,
          req.body as RequestDataExportInput,
          metaOf(req),
        ),
      );
    },
  );

  router.post(
    '/data-export/download',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(downloadDataExportSchema),
    async (req, res) => {
      const file = await dataExport.download(
        currentUser(req).id,
        (req.body as DownloadDataExportInput).token,
        metaOf(req),
      );
      // Personal data: never kept by a cache, and offered to the browser as a file.
      res.set('Cache-Control', 'no-store');
      res.set('Content-Disposition', 'attachment; filename="my-data.json"');
      res.json(file);
    },
  );

  // Deleting the account (docs/personal-data.md, "Deleting an account"). The first route only emails a
  // single-use link to the account's own address; the second redeems it and deletes the account, for good.
  router.post(
    '/delete',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(requestDeleteAccountSchema),
    async (req, res) => {
      res.set('Cache-Control', 'no-store');
      res.json(
        await deleteAccount.request(
          currentUser(req).id,
          req.body as RequestDeleteAccountInput,
          metaOf(req),
        ),
      );
    },
  );

  router.post(
    '/delete/confirm',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(confirmDeleteAccountSchema),
    async (req, res) => {
      // Every session of the account is dead once it was claimed - deleted, or closed and waiting to be finished -
      // so this browser must not keep presenting its cookies either way.
      const forgetCookies = (): void => {
        clearAllCookies(res, env);
      };
      try {
        await deleteAccount.confirm(
          currentUser(req).id,
          (req.body as ConfirmDeleteAccountInput).token,
          metaOf(req),
        );
      } catch (error) {
        if (error instanceof DeletionInProgressError) forgetCookies();
        throw error;
      }
      forgetCookies();
      res.set('Cache-Control', 'no-store');
      res.json({ ok: true });
    },
  );

  // Two-factor authentication. Each of these needs the password, and turning it on or off ends every
  // session of the account and gives this browser a fresh one, like a password change.
  router.post(
    '/2fa/setup',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(startTwoFactorSetupSchema),
    async (req, res) => {
      const setup = await twoFactor.setup(
        currentUser(req).id,
        req.body as StartTwoFactorSetupInput,
        metaOf(req),
      );
      // The secret is in this answer and nowhere else: it must not be kept by a cache.
      res.set('Cache-Control', 'no-store');
      res.json(setup);
    },
  );

  router.post(
    '/2fa/enable',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(enableTwoFactorSchema),
    async (req, res) => {
      const { user, tokens, backupCodes } = await twoFactor.enable(
        currentUser(req).id,
        req.body as EnableTwoFactorInput,
        metaOf(req),
      );
      setAuthCookies(res, env, tokens);
      // The backup codes are in this answer and nowhere else: they must not be kept by a cache.
      res.set('Cache-Control', 'no-store');
      res.json({ user, backupCodes });
    },
  );

  router.post(
    '/2fa/backup-codes',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(regenerateBackupCodesSchema),
    async (req, res) => {
      const result = await twoFactor.regenerateBackupCodes(
        currentUser(req).id,
        req.body as RegenerateBackupCodesInput,
        metaOf(req),
      );
      res.set('Cache-Control', 'no-store');
      res.json(result);
    },
  );

  router.post(
    '/2fa/disable',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(disableTwoFactorSchema),
    async (req, res) => {
      const { user, tokens } = await twoFactor.disable(
        currentUser(req).id,
        req.body as DisableTwoFactorInput,
        metaOf(req),
      );
      setAuthCookies(res, env, tokens);
      res.json({ user });
    },
  );

  return router;
};

/**
 * Mounted at `/api/auth/sign-out-others`, not under `/api/account`: the refresh cookie is only ever
 * sent to `/api/auth`, and this action must see it. It mints a long-lived session, so it needs the
 * caller to hold one (the access cookie alone is worth 15 minutes).
 */
export const createSignOutOthersRouter = ({
  env,
  service,
  requireAuth,
}: AccountRouterDependencies): Router => {
  const router = Router();

  router.post(
    '/',
    requireAuth,
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(endOtherSessionsSchema),
    async (req, res) => {
      const tokens = await service.endOtherSessions(
        currentUser(req).id,
        refreshCookieOf(req),
        metaOf(req),
      );
      setAuthCookies(res, env, tokens);
      res.json({ ok: true });
    },
  );

  return router;
};
