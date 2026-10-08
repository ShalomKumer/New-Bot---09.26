import type { Types } from 'mongoose';
import { randomUrlSafeToken, sha256Hex } from '../../../platform/crypto/random-token.js';
import { TwoFactorChallengeModel } from './challenge.model.js';

/** Long enough to find the phone, short enough that a stolen cookie is worth little. */
export const CHALLENGE_TTL_SECONDS = 5 * 60;

/** 32 random bytes as base64url: exactly 43 characters of [A-Za-z0-9_-]. */
const CHALLENGE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Starts a challenge for an account whose first factor has just been proven. Returns the token. */
export const createChallenge = async (user: {
  readonly _id: Types.ObjectId;
  readonly sessionVersion: number;
}): Promise<string> => {
  const token = randomUrlSafeToken(32);
  await TwoFactorChallengeModel.create({
    userId: user._id,
    tokenHash: sha256Hex(token),
    sessionVersion: user.sessionVersion,
    expiresAt: new Date(Date.now() + CHALLENGE_TTL_SECONDS * 1000),
  });
  return token;
};

/** The challenge a cookie value names, if it names one that exists. Says nothing of whether it is live. */
export const findChallenge = (token: string | undefined) =>
  token !== undefined && CHALLENGE_TOKEN_PATTERN.test(token)
    ? TwoFactorChallengeModel.findOne({ tokenHash: sha256Hex(token) })
    : Promise.resolve(null);

/** Spends a challenge. `false` when someone else spent it first: one challenge, one session. */
export const spendChallenge = async (id: Types.ObjectId, now: Date): Promise<boolean> => {
  const spent = await TwoFactorChallengeModel.findOneAndUpdate(
    { _id: id, usedAt: { $exists: false }, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
  );
  return spent !== null;
};
