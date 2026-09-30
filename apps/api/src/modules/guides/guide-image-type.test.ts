import { describe, expect, it } from 'vitest';
import { sniffImageType } from './guide-image-type.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x1a, 0x00, 0x00, 0x00]),
  Buffer.from('WEBPVP8 '),
]);

describe('sniffImageType', () => {
  it('recognises PNG, JPEG and WebP by their first bytes', () => {
    expect(sniffImageType(PNG)).toBe('image/png');
    expect(sniffImageType(JPEG)).toBe('image/jpeg');
    expect(sniffImageType(WEBP)).toBe('image/webp');
  });

  it.each([
    ['SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
    ['HTML', Buffer.from('<!doctype html><script>alert(1)</script>')],
    ['GIF', Buffer.from('GIF89a\x01\x00\x01\x00')],
    ['plain text', Buffer.from('hello')],
    ['a PDF', Buffer.from('%PDF-1.7')],
    ['an empty file', Buffer.alloc(0)],
  ])('refuses %s', (_label, data) => {
    expect(sniffImageType(data)).toBeNull();
  });

  it('refuses a truncated header', () => {
    expect(sniffImageType(PNG.subarray(0, 7))).toBeNull();
    expect(sniffImageType(JPEG.subarray(0, 2))).toBeNull();
    expect(sniffImageType(Buffer.from('RIFF'))).toBeNull();
  });

  it('refuses a RIFF container that is not WebP (a WAV or AVI is not a screenshot)', () => {
    const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt ')]);
    expect(sniffImageType(wav)).toBeNull();
  });

  it('goes by the bytes, so a signature hidden after leading text does not count', () => {
    expect(sniffImageType(Buffer.concat([Buffer.from(' '), PNG]))).toBeNull();
  });
});
