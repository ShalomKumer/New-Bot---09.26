import { z } from 'zod';
import {
  connectionModeSchema,
  exchangeIdSchema,
  exchangeNetworkSchema,
  legalVersionSchema,
} from '@app/shared';
import { currentPasswordSchema } from '../auth/auth.schemas.js';
import { twoFactorCodeSchema } from '../auth/two-factor/two-factor.schemas.js';

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'must be a valid id');

const labelSchema = z.string().trim().min(1).max(80);

// A key and its secret: trimmed, because one pasted with a trailing space or newline is the same
// key, and the value that is verified with the exchange is the value that is stored.
const apiCredentialSchema = z.string().trim().min(10).max(256);

/** The sub-account a bot runs on, key included: what starting a bot and moving it both take. */
const accountFields = {
  exchange: exchangeIdSchema,
  label: labelSchema,
  subAccountRef: z.string().trim().min(1).max(200),
  apiKey: apiCredentialSchema,
  apiSecret: apiCredentialSchema,
};

/**
 * What the owner sends to prove it is them at the keyboard, for anything that puts a real key or a real account on a bot: the password and a
 * two-factor code. Optional in the shape; what the real exchange needs is said by the rule of each schema or, for a bot that already exists, by
 * the use case that reads which network the bot is on.
 */
const realMoneyProofFields = {
  currentPassword: currentPasswordSchema.optional(),
  twoFactorCode: twoFactorCodeSchema.optional(),
};

/**
 * Starting a bot: the strategy and the sub-account it runs on, key included. There is no account
 * without a bot, so the two are created together or not at all. `riskAccepted` is the version of the
 * risk disclosure that was on screen when the person ticked the box for THIS bot.
 */
export const createConnectionSchema = z
  .object({
    botId: objectIdSchema,
    ...accountFields,
    riskAccepted: legalVersionSchema,
    // How the bot trades. Required: nothing is preselected, and a request that names none starts nothing (docs/engine.md, decision 6 ended with
    // `feature/web-manual-mode`). Required HERE and not in the stored model: bots made before the choice existed have none and are still read.
    mode: connectionModeSchema,
    // The market the bot is on. Omitted means the testnet (play money): the real exchange is always something a person asked for, by name.
    network: exchangeNetworkSchema.optional(),
    ...realMoneyProofFields,
  })
  .strict()
  .superRefine((input, ctx) => {
    // The real exchange needs the proof in the same request; the testnet takes none, so a password is never sent where it is not needed.
    const real = input.network === 'mainnet';
    for (const field of ['currentPassword', 'twoFactorCode'] as const) {
      if (real && input[field] === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: 'is required for the real exchange',
        });
      }
      if (!real && input[field] !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: 'is accepted only for the real exchange',
        });
      }
    }
  });
export type CreateConnectionInput = z.infer<typeof createConnectionSchema>;

/**
 * Moving a bot to another sub-account, on this exchange or another: the whole new account, key
 * included. The bot itself is the one in the URL, and its identity is not up for change.
 */
export const switchConnectionAccountSchema = z
  .object({
    ...accountFields,
    // The tag of the account the user was shown (`createAccountTagger`): the move is refused if the bot
    // is on another one by now.
    expectedAccount: z.string().regex(/^[0-9a-f]{32}$/, 'must be an account tag'),
    // Read only for a bot of the real market (the bot's own network): the password and a code.
    ...realMoneyProofFields,
  })
  .strict();
export type SwitchConnectionAccountInput = z.infer<typeof switchConnectionAccountSchema>;

/**
 * Asking whether a key could become the bot's new account, without saving anything: just the key
 * and the exchange it is for. The name and reference the user types are not needed to decide.
 */
export const checkConnectionAccountSchema = z
  .object({
    exchange: accountFields.exchange,
    apiKey: accountFields.apiKey,
    apiSecret: accountFields.apiSecret,
  })
  .strict();
export type CheckConnectionAccountInput = z.infer<typeof checkConnectionAccountSchema>;

/**
 * Replacing the key behind a bot: a new key and secret for the SAME sub-account. Nothing else about
 * the account can arrive here - the exchange is the bot's own, and the sub-account's identity is
 * read from the exchange, never from the request.
 */
export const replaceConnectionKeySchema = z
  .object({
    apiKey: apiCredentialSchema,
    apiSecret: apiCredentialSchema,
    // Read only for a bot of the real market (the bot's own network): the password and a code.
    ...realMoneyProofFields,
  })
  .strict();
export type ReplaceConnectionKeyInput = z.infer<typeof replaceConnectionKeySchema>;

/**
 * `disabled` is deliberately not a valid input here - it is a system-only
 * state (see USER_CONNECTION_STATUS_TRANSITIONS in @app/shared), so a request
 * for it is rejected at validation instead of reaching the transition check.
 */
export const changeConnectionStatusSchema = z
  .object({ status: z.enum(['active', 'paused']) })
  .strict();
export type ChangeConnectionStatusInput = z.infer<typeof changeConnectionStatusSchema>;

/**
 * Changing how a bot trades. To `manual` is one press (the safe direction: nothing goes out without the owner). To `auto` the owner proves
 * who they are again - the password, and the code when two-factor is on - because from then on every signal becomes a real order.
 */
export const changeConnectionModeSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('manual') }).strict(),
  z
    .object({
      mode: z.literal('auto'),
      currentPassword: currentPasswordSchema,
      twoFactorCode: twoFactorCodeSchema.optional(),
    })
    .strict(),
]);
export type ChangeConnectionModeInput = z.infer<typeof changeConnectionModeSchema>;
