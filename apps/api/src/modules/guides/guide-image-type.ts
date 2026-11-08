import type { GuideImageContentType } from '@app/shared';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);

/** Whether the bytes carry this prefix at this offset. */
const startsWith = (data: Buffer, prefix: Buffer, offset = 0): boolean =>
  data.length >= offset + prefix.length &&
  data.subarray(offset, offset + prefix.length).equals(prefix);

/**
 * What the bytes actually are, or `null` when they are not an accepted image.
 *
 * The caller's `Content-Type` header and the file name are claims an uploader controls; the first
 * bytes are what a browser will go by. Only PNG, JPEG and WebP are accepted - never SVG, which can
 * carry script, and never anything else that merely says it is an image.
 */
export const sniffImageType = (data: Buffer): GuideImageContentType | null => {
  if (startsWith(data, PNG)) return 'image/png';
  if (startsWith(data, JPEG)) return 'image/jpeg';
  if (startsWith(data, Buffer.from('RIFF')) && startsWith(data, Buffer.from('WEBP'), 8)) {
    return 'image/webp';
  }
  return null;
};
