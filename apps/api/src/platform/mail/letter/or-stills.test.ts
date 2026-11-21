import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { orStill } from './or-stills.js';

/** The hashes written in `apps/api/assets/mail/SOURCE.md`: a still that changes must change them there too. */
const PINNED = {
  calm: 'd7cc87eabe462a2c5107e7b2e44ffca67d514f8235bff805ad2863f7646b5e49',
  happy: '60e7c1e04a07a02fd48fce5ca3b7a094bfcf209b8e193d29b961692a8ee65853',
} as const;

const SOURCE = readFileSync(new URL('../../../../assets/mail/SOURCE.md', import.meta.url), 'utf8');

describe("Or's stills", () => {
  for (const face of ['calm', 'happy'] as const) {
    it(`${face}: a PNG of 192 by 226 pixels with transparency, small, and the file SOURCE.md names`, () => {
      const still = orStill(face);
      const bytes = Buffer.from(still.content);

      expect(bytes.subarray(0, 8)).toEqual(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      );
      expect(bytes.subarray(12, 16).toString('latin1')).toBe('IHDR');
      expect(bytes.readUInt32BE(16)).toBe(192);
      expect(bytes.readUInt32BE(20)).toBe(226);
      expect(bytes[25]).toBe(6); // RGBA: the space around the white arch is transparent, for a dark client.
      expect(bytes.length).toBeLessThan(40 * 1024);

      const hash = createHash('sha256').update(bytes).digest('hex');
      expect(hash).toBe(PINNED[face]);
      expect(SOURCE).toContain(hash);
    });

    it(`${face}: embedded by its cid, and read only once`, () => {
      expect(orStill(face)).toMatchObject({
        cid: `or-${face}`,
        filename: `or-${face}.png`,
        contentType: 'image/png',
      });
      expect(orStill(face)).toBe(orStill(face));
    });
  }
});
