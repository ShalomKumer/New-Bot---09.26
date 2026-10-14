import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '../../platform/logger.js';
import { createTestEnv, useMemoryMongo } from '../../test/helpers.js';
import { AuditLogModel } from './audit-log.model.js';
import { createAuditService } from './audit.service.js';

useMemoryMongo();

describe('createAuditService', () => {
  it('record writes in the background, never throws, and says so in the log when the write is refused', async () => {
    const lines: string[] = [];
    const logger = createLogger(createTestEnv({ LOG_LEVEL: 'error' }), {
      write: (line: string) => void lines.push(line),
    });
    const audit = createAuditService(logger);

    // Refused by the schema (a browser string longer than the log stores): the call itself is silent...
    expect(() =>
      audit.record({ action: 'test.background.refused', userAgent: 'U'.repeat(500) }),
    ).not.toThrow();
    // ...and the failure is logged, never lost without a word.
    await vi.waitFor(() => {
      expect(lines.join('')).toContain('Failed to write audit log entry');
    });
    expect(lines.join('')).toContain('test.background.refused');
    expect(await AuditLogModel.countDocuments({ action: 'test.background.refused' })).toBe(0);
  });

  it('record writes an entry that is accepted', async () => {
    const audit = createAuditService(createLogger(createTestEnv()));
    audit.record({ action: 'test.background.ok' });
    await vi.waitFor(async () => {
      expect(await AuditLogModel.countDocuments({ action: 'test.background.ok' })).toBe(1);
    });
  });

  it('recordStrict is awaited and writes the entry', async () => {
    const audit = createAuditService(createLogger(createTestEnv()));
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
    const audit = createAuditService(createLogger(createTestEnv()));
    await expect(
      audit.recordStrict({ action: 'test.strict.refused', userAgent: 'U'.repeat(500) }),
    ).rejects.toThrow();
    expect(await AuditLogModel.countDocuments({ action: 'test.strict.refused' })).toBe(0);
  });
});
