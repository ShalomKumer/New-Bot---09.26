import type { ExchangeId, GuideImageContentType, GuideStep, SaveGuideInput } from '@app/shared';
import type { RequestMeta } from '../auth/auth.types.js';

/** What clients see. An exchange nobody has written a guide for yet is version 0 with no steps. */
export interface GuideView {
  readonly exchange: ExchangeId;
  readonly steps: GuideStep[];
  readonly version: number;
  readonly updatedAt: string | null;
}

/** What the admin gets back for an uploaded screenshot: its id, its type and its size. */
export interface GuideImageView {
  readonly id: string;
  readonly contentType: GuideImageContentType;
  readonly size: number;
}

/** The per-exchange guide for starting to trade, and the screenshots it shows. */
export interface GuideService {
  /** The guide of an exchange; one nobody has written yet is version 0 with no steps. */
  get(exchange: ExchangeId): Promise<GuideView>;
  /** Saves the guide at the version the admin opened (a stale one is refused), then sweeps the images it dropped. */
  save(
    exchange: ExchangeId,
    input: SaveGuideInput,
    adminId: string,
    meta: RequestMeta,
  ): Promise<GuideView>;
  /** Stores an uploaded screenshot, its type read from the bytes; it stays an admin's draft until a guide shows it. */
  addImage(
    exchange: ExchangeId,
    data: Buffer,
    adminId: string,
    meta: RequestMeta,
  ): Promise<GuideImageView>;
  /**
   * A screenshot's bytes. Anyone signed in may read one that a saved guide shows; one that is only
   * uploaded (not saved into a guide yet) is an admin's draft, and is hidden from everyone else.
   */
  getImage(
    id: string,
    options: { readonly includeUnpublished: boolean },
  ): Promise<{ contentType: GuideImageContentType; data: Buffer }>;
}
