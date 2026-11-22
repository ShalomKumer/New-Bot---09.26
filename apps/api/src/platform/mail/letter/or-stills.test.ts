import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { orStill } from './or-stills.js';

/** The hashes written in `apps/api/assets/mail/SOURCE.md`: a still that changes must change them there too. */
const PINNED = {
  calm: 'd7cc87eabe462a2c5107e7b2e44ffca67d514f8235bff805ad2863f7646b5e49',
  happy: '484596e8ebebfc2377cb93ad82a11c2aca963d8ce7aa3a05feed5eaf780f0fb2',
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

// The user decided on 2026-11-22 that the welcome mail's Or is the site's own happy face, not the sketch's (smiling eyes, orange strokes).
describe("the happy still is the site's own happy face", () => {
  const asset = (name: string) =>
    readFileSync(new URL(`../../../../assets/mail/${name}`, import.meta.url), 'utf8');
  /** The drawing of the site's faces (`FACES.happy`), read as text: the API cannot import the web app, but a test may read its file. */
  const facesFile = new URL('../../../../../web/src/dna/character/faces.ts', import.meta.url);
  if (!existsSync(facesFile)) {
    throw new Error(
      "apps/web/src/dna/character/faces.ts moved: the mail's happy still is drawn from FACES.happy there - " +
        'point this test at the new place and check that or-happy.svg and its PNG still match it',
    );
  }
  const faces = readFileSync(facesFile, 'utf8');

  const CALM = {
    brows: 'M80 99 C85 96 90 96 94 98 M106 98 C110 96 115 96 120 99',
    mouth: 'M94 134 C98 137 103 137 107 134',
  } as const;
  const HAPPY = {
    brows: 'M80 97 C85 94 90 94 94 96 M106 96 C110 94 115 94 120 97',
    mouth: 'M90 132 C96 141 105 141 111 132',
  } as const;

  it('is the calm SVG with only its brows and its mouth changed: the crop, the arch, the stroke and the colours are the calm still’s', () => {
    const expected = asset('or-calm.svg')
      .replace(`<path d="${CALM.brows}"/>`, `<path d="${HAPPY.brows}"/>`)
      .replace(`<path d="${CALM.mouth}"/>`, `<path d="${HAPPY.mouth}"/>`);

    expect(expected).not.toBe(asset('or-calm.svg'));
    expect(asset('or-happy.svg')).toBe(expected);
  });

  it('has no orange strokes and no smiling eyes: the sketch’s happy still is gone', () => {
    const happy = asset('or-happy.svg');

    expect(happy).not.toContain('stroke="#F06A2A"');
    expect(happy).toContain('<circle cx="88" cy="113" r="4.8"/>');
    expect(happy).toContain('<circle cx="112" cy="113" r="4.8"/>');
  });

  // If the site's face is redrawn, the mail must be drawn again with it: this fails until the SVG, the PNG and the hash are.
  it('has the brows and the mouth that `FACES.happy` of the web app has', () => {
    const start = faces.indexOf('happy: {');
    const happy = faces.slice(start, faces.indexOf('},', start));

    expect(start).toBeGreaterThan(-1);
    expect(happy).toContain(`'M80 97 C85 94 90 94 94 96'`);
    expect(happy).toContain(`'M106 96 C110 94 115 94 120 97'`);
    expect(happy).toContain(`'${HAPPY.mouth}'`);
    expect(happy).toContain(`eyes: 'dots'`);
  });
});
