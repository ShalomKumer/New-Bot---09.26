import type { Types } from 'mongoose';
import { randomUrlSafeToken, sha256Hex } from '../../../platform/crypto/random-token.js';
import { AddPasswordGrantModel } from './grant.model.js';

/** Long enough to choose a password, short enough that a stolen cookie is worth little. */
export const ADD_PASSWORD_GRANT_TTL_SECONDS = 10 * 60;

/** 32 random bytes as base64url: exactly 43 characters of [A-Za-z0-9_-]. */
const GRANT_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Records that Google has just been proven for this account. Returns the token for the cookie. The
 * newest proof is the only one: a grant an earlier trip left behind (skipped, abandoned) is retired.
 */
export const createAddPasswordGrant = async (user: {
  readonly _id: Types.ObjectId;
  readonly sessionVersion: number;
}): Promise<string> => {
  await AddPasswordGrantModel.deleteMany({ userId: user._id });
  const token = randomUrlSafeToken(32);
  await AddPasswordGrantModel.create({
    userId: user._id,
    tokenHash: sha256Hex(token),
    sessionVersion: user.sessionVersion,
    expiresAt: new Date(Date.now() + ADD_PASSWORD_GRANT_TTL_SECONDS * 1000),
  });
  return token;
};

/** The grant a cookie value names, if it names one that exists. Says nothing of whether it is live. */
export const findAddPasswordGrant = (token: string | undefined) =>
  token !== undefined && GRANT_TOKEN_PATTERN.test(token)
    ? AddPasswordGrantModel.findOne({ tokenHash: sha256Hex(token) })
    : Promise.resolve(null);

/** Spends a grant. `false` when someone else spent it first: one grant, one password. */
export const spendAddPasswordGrant = async (id: Types.ObjectId, now: Date): Promise<boolean> => {
  const spent = await AddPasswordGrantModel.findOneAndUpdate(
    { _id: id, usedAt: { $exists: false }, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
  );
  return spent !== null;
};
