import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_LEGAL_DOCUMENTS,
  CURRENT_LEGAL_VERSIONS,
  legalAcceptanceSchema,
  legalDocumentSchema,
  legalStandingSchema,
  legalVersionSchema,
} from './legal.js';

describe('CURRENT_LEGAL_VERSIONS', () => {
  it('has a well-formed version for every document, and no other key', () => {
    expect(Object.keys(CURRENT_LEGAL_VERSIONS).sort()).toEqual(
      [...legalDocumentSchema.options].sort(),
    );
    for (const version of Object.values(CURRENT_LEGAL_VERSIONS)) {
      expect(legalVersionSchema.safeParse(version).success).toBe(true);
    }
  });

  it('keeps the risk disclosure out of what an account accepts once', () => {
    expect(ACCOUNT_LEGAL_DOCUMENTS).toEqual(['terms', 'privacy']);
  });
});

describe('legalVersionSchema', () => {
  it.each(['2026-10-10', '1999-01-31'])('accepts %s', (version) => {
    expect(legalVersionSchema.safeParse(version).success).toBe(true);
  });

  it.each(['', 'latest', '2026-1-1', '2026-10-10T00:00', ' 2026-10-10', '2026/10/10', '20261010'])(
    'refuses %j',
    (version) => {
      expect(legalVersionSchema.safeParse(version).success).toBe(false);
    },
  );
});

describe('legalAcceptanceSchema', () => {
  it('needs both documents, and nothing else', () => {
    expect(
      legalAcceptanceSchema.safeParse({ terms: '2026-10-10', privacy: '2026-10-10' }).success,
    ).toBe(true);
    expect(legalAcceptanceSchema.safeParse({ terms: '2026-10-10' }).success).toBe(false);
    expect(legalAcceptanceSchema.safeParse({ privacy: '2026-10-10' }).success).toBe(false);
    expect(legalAcceptanceSchema.safeParse({}).success).toBe(false);
    expect(
      legalAcceptanceSchema.safeParse({
        terms: '2026-10-10',
        privacy: '2026-10-10',
        risk: '2026-10-10',
      }).success,
    ).toBe(false);
  });
});

describe('legalStandingSchema', () => {
  it('is pending or current, and nothing else', () => {
    expect(legalStandingSchema.options).toEqual(['pending', 'current']);
    for (const wrong of ['', 'Pending', 'all', 'closed', ' current'])
      expect(legalStandingSchema.safeParse(wrong).success).toBe(false);
  });
});
