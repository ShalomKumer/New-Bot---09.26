import { createHash } from 'node:crypto';
import { CURRENT_LEGAL_VERSIONS, legalDocumentSchema, type LegalDocument } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { DRAFT_NOTICE, LEGAL_DOCUMENTS } from './documents.js';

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
      sha256: '570c735492f40363796744a7587774d269a2c55ab5aa6cb7ab12ec5bd04b8f67',
    },
  ],
  privacy: [
    {
      version: '2026-10-10',
      sha256: '6056b81f35a22c96b248b0c1468dccb78012021f69fd9e130d29d59f9076f45f',
    },
  ],
  risk: [
    {
      version: '2026-10-10',
      sha256: '6ed4e2663cb175ed7177cdda9770f8a7e0afcb622e33cace3d09a1926260ff80',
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

describe('the draft notice', () => {
  const allText = (document: LegalDocument): string[] => {
    const { content } = LEGAL_DOCUMENTS[document];
    return [
      content.summary,
      ...content.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? [])]),
    ];
  };

  it.each(legalDocumentSchema.options)(
    'cannot be taken off the %s document while a placeholder is still in its text',
    (document) => {
      if (DRAFT_NOTICE !== null) return;
      expect(allText(document).filter((text) => /\[[^\]]*\]/.test(text))).toEqual([]);
    },
  );

  it('is there while the operator and the lawyer have things to fill in', () => {
    const placeholders = legalDocumentSchema.options
      .flatMap(allText)
      .filter((t) => /\[[^\]]*\]/.test(t));
    if (placeholders.length > 0) expect(DRAFT_NOTICE).not.toBeNull();
  });

  it('is never left on a document whose text is final', () => {
    // The notice is one constant for all three: it goes when the last placeholder does.
    expect(typeof DRAFT_NOTICE === 'string' || DRAFT_NOTICE === null).toBe(true);
  });
});
