import { Types } from 'mongoose';
import { NotFoundError } from '../../../platform/http/errors.js';
import { encryptSecret } from '../../../platform/crypto/secret-box.js';
import type { AuditService } from '../../audit/audit.service.js';
import { NOT_FOUND_MESSAGE } from '../bot.constants.js';
import { generateWebhookSecret, webhookSecretContext } from '../bot.helpers.js';
import { BotModel } from '../bot.model.js';
import type { BotService } from '../bot.types.js';

export interface RotateSecretDependencies {
  readonly audit: AuditService;
  readonly encryptionKey: Buffer;
}

/** Gives the strategy a new webhook secret, sealed under its id and given back once; it replaces the old one in a single write. */
export const createRotateSecret =
  ({ audit, encryptionKey }: RotateSecretDependencies): BotService['rotateSecret'] =>
  async (id, adminId, meta) => {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);
    // Normalized (lowercase, canonical) form - must match what `bot._id.toString()`
    // produces, since that is what a future decrypt will use as the AAD context.
    const normalizedId = new Types.ObjectId(id).toString();

    const webhookSecret = generateWebhookSecret();
    const bot = await BotModel.findOneAndUpdate(
      { _id: id },
      {
        $set: {
          webhookSecretEncrypted: encryptSecret(
            encryptionKey,
            webhookSecret,
            webhookSecretContext(normalizedId),
          ),
        },
      },
      { returnDocument: 'after' },
    );
    if (bot === null) throw new NotFoundError(NOT_FOUND_MESSAGE);

    audit.record({
      action: 'bot.rotate_secret',
      actorUserId: adminId,
      targetType: 'bot',
      targetId: bot._id.toString(),
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return { bot, webhookSecret };
  };
