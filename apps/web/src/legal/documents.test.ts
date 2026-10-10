import { createHash } from 'node:crypto';
import { CURRENT_LEGAL_VERSIONS, legalDocumentSchema, type LegalDocument } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { LEGAL_DOCUMENTS } from './documents.js';

/**
 * A tripwire, not a lock: it makes changing the text of a document an explicit act. Each entry is a
 * version that was published and the fingerprint of its text; the LAST one is the version in force.
 *
 * To change a document: move its version in `packages/shared/src/domain/legal.ts` to today's date and
 * ADD an entry here for it. Never edit an entry that was published - a person accepted exactly that
 * text, and the evidence of it (the `consents` collection) points at this version.
 */
const PUBLISHED: Readonly<Record<LegalDocument, readonly { version: string; sha256: string }[]>> = {
  terms: [
    {
      version: '2026-10-10',
      sha256: '3d1b9dd2f45ba3ab8d7fbde0da244777259bd3d5722273b39c4f6f7915d60bd9',
    },
  ],
  privacy: [
    {
      version: '2026-10-10',
      sha256: '56e350777741637157cc5473970cd8bfa3e735f0b61055be91a53ef6597edb33',
    },
  ],
  risk: [
    {
      version: '2026-10-10',
      sha256: 'c65653090431e821e3ed4b3dab2390e89dbf34fbcf35cabe584c750ccb3eeaf3',
    },
  ],
};

const fingerprint = (document: LegalDocument): string =>
  createHash('sha256').update(JSON.stringify(LEGAL_DOCUMENTS[document].content)).digest('hex');

describe.each(legalDocumentSchema.options)('the %s document', (document) => {
  const published = PUBLISHED[document];
  const latest = published[published.length - 1];

  it('is shown at the version the API accepts', () => {
    expect(LEGAL_DOCUMENTS[document].version).toBe(CURRENT_LEGAL_VERSIONS[document]);
  });

  it('has its version in force as the last published one, and versions only go forward', () => {
    expect(latest?.version).toBe(CURRENT_LEGAL_VERSIONS[document]);
    const versions = published.map((entry) => entry.version);
    expect(versions).toEqual([...versions].sort());
    expect(new Set(versions).size).toBe(versions.length);
  });

  it('has the text that was published under that version', () => {
    expect(
      fingerprint(document),
      `The text of "${document}" changed. Move CURRENT_LEGAL_VERSIONS.${document} to a new date ` +
        `and add { version, sha256: '${fingerprint(document)}' } to PUBLISHED - do not edit an old entry.`,
    ).toBe(latest?.sha256);
  });

  it('has no empty heading, summary or paragraph', () => {
    const { content } = LEGAL_DOCUMENTS[document];
    expect(content.title.trim()).not.toBe('');
    expect(content.summary.trim()).not.toBe('');
    expect(content.sections.length).toBeGreaterThan(0);
    for (const section of content.sections) {
      expect(section.heading.trim()).not.toBe('');
      expect(section.paragraphs.length + (section.bullets?.length ?? 0)).toBeGreaterThan(0);
      for (const text of [...section.paragraphs, ...(section.bullets ?? [])]) {
        expect(text.trim()).not.toBe('');
      }
    }
  });
});
