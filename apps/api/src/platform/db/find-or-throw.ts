import { Types, type HydratedDocument, type Model } from 'mongoose';
import { NotFoundError } from '../http/errors.js';

/**
 * Load a document by id (plus any extra scoping filter, e.g. `{ userId }` for
 * an owned resource), or throw a generic 404. A malformed id is treated the
 * same as a missing one - it never reaches Mongoose as a raw query and risks
 * a CastError.
 */
export const findOneOrThrow = async <T>(
  model: Model<T>,
  id: string,
  extraFilter: Record<string, unknown>,
  message: string,
): Promise<HydratedDocument<T>> => {
  if (!Types.ObjectId.isValid(id)) throw new NotFoundError(message);

  const doc = await model.findOne({ _id: id, ...extraFilter });
  if (doc === null) throw new NotFoundError(message);
  return doc;
};
