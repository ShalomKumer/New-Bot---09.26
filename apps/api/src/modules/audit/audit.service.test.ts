import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '../../platform/logger.js';
import { createTestEnv, useMemoryMongo } from '../../test/helpers.js';
import { AuditLogModel } from './audit-log.model.js';
import { createAuditService } from './audit.service.js';

useMemoryMongo();

const logger = createLogger(createTestEnv());

describe('createAuditService', () => {
  it('record writes in the background and never throws', async () => {
    const audit = createAuditService(logger);
    audit.record({ action: 'test.background', userAgent: 'U'.repeat(500) });
    // A write the schema refuses is logged and swallowed: the request it belongs to goes on.
    await vi.waitFor(async () => {
      expect(await AuditLogModel.countDocuments({ action: 'test.background' })).toBe(0);
    });
  });

  it('recordStrict is awaited and writes the entry', async () => {
    const audit = createAuditService(logger);
    await audit.recordStrict({
      action: 'test.strict',
      outcome: 'failure',
      targetType: 'user',
      targetId: 'abc',
      metadata: { reason: 'because' },
    });
    const row = await AuditLogModel.findOne({ action: 'test.strict' });
    expect(row?.outcome).toBe('failure');
    expect(row?.targetId).toBe('abc');
    expect(row?.metadata).toEqual({ reason: 'because' });
  });

  it('recordStrict rejects when the entry cannot be written - the caller must not go on', async () => {
    const audit = createAuditService(logger);
    await expect(
      audit.recordStrict({ action: 'test.strict.refused', userAgent: 'U'.repeat(500) }),
    ).rejects.toThrow();
    expect(await AuditLogModel.countDocuments({ action: 'test.strict.refused' })).toBe(0);
  });
});
