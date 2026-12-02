import type { Types } from 'mongoose';
import type { ExchangeCredentials } from '../../../exchanges/adapter.js';
import { DecryptionFailedError, decryptSecret } from '../../../platform/crypto/secret-box.js';
import { ConnectionModel } from '../../../platform/db/models.js';
import { secretContext } from '../../connections/exchange-key.js';

/** An opened key, with the name of the sealed key it was opened from (see `loadKeyedCredentials`). */
export interface KeyedCredentials {
  readonly credentials: ExchangeCredentials;
  /**
   * Names WHICH key this is: the random starting value of its sealed form, which every write of a key makes anew. A refusal of this key is
   * written to the bot only while the bot still holds it, so a key the owner has just replaced is never paused for the old one's refusal.
   * Not a secret (it is stored beside the ciphertext and opens nothing), and still never logged or shown.
   */
  readonly keyIv: string;
}

/**
 * THE one function that opens a bot's exchange key and secret (docs/engine.md, "Rules every branch keeps", 5). The two fields are
 * `select: false`, so no other query carries them; asking for them by name happens here and nowhere else in the worker, and what comes out
 * is held in memory for one step and handed to the adapter - never logged, never stored, never put in an answer.
 *
 * Each value was sealed bound to its bot and its field, so one that was copied from another bot (or tampered with) does not open.
 * Returns null when the bot is gone or its key cannot be opened - the caller treats that as "cannot trade, and cannot ask".
 */
export const loadKeyedCredentials = async ({
  connectionId,
  encryptionKey,
}: {
  connectionId: Types.ObjectId;
  encryptionKey: Buffer;
}): Promise<KeyedCredentials | null> => {
  const bot = await ConnectionModel.findById(connectionId).select(
    '+account.apiKeyEncrypted +account.apiSecretEncrypted',
  );
  if (bot === null) return null;
  try {
    const id = bot._id.toString();
    const { apiKeyEncrypted: key, apiSecretEncrypted: secret } = bot.account;
    return {
      credentials: {
        apiKey: decryptSecret(
          encryptionKey,
          { v: 1, iv: key.iv, ciphertext: key.ciphertext, tag: key.tag },
          secretContext(id, 'apiKeyEncrypted'),
        ),
        apiSecret: decryptSecret(
          encryptionKey,
          { v: 1, iv: secret.iv, ciphertext: secret.ciphertext, tag: secret.tag },
          secretContext(id, 'apiSecretEncrypted'),
        ),
      },
      keyIv: key.iv,
    };
  } catch (error) {
    if (error instanceof DecryptionFailedError) return null;
    throw error;
  }
};

/** The bot's opened key and secret, and nothing else of it (see `loadKeyedCredentials`). */
export const loadCredentials = async (request: {
  connectionId: Types.ObjectId;
  encryptionKey: Buffer;
}): Promise<ExchangeCredentials | null> =>
  (await loadKeyedCredentials(request))?.credentials ?? null;
