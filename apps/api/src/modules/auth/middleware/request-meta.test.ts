import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { MAX_IP_LENGTH, MAX_USER_AGENT_LENGTH, metaOf } from './request-meta.js';

const requestWith = (ip: string | undefined, userAgent: string | undefined): Request =>
  ({
    ip,
    get: (name: string) => (name.toLowerCase() === 'user-agent' ? userAgent : undefined),
  }) as unknown as Request;

describe('metaOf', () => {
  it('hands on the address and the browser as they came', () => {
    expect(metaOf(requestWith('203.0.113.9', 'Mozilla/5.0 Chrome/126'))).toEqual({
      ip: '203.0.113.9',
      userAgent: 'Mozilla/5.0 Chrome/126',
    });
  });

  it('has nothing for what was not sent', () => {
    expect(metaOf(requestWith(undefined, undefined))).toEqual({
      ip: undefined,
      userAgent: undefined,
    });
  });

  it('keeps a value that is exactly as long as the log stores it', () => {
    const exact = 'U'.repeat(MAX_USER_AGENT_LENGTH);
    expect(metaOf(requestWith('1.2.3.4', exact)).userAgent).toBe(exact);
  });

  it('cuts a browser string that is longer than the log stores - a write that is refused is a record that is lost', () => {
    const meta = metaOf(requestWith('1.2.3.4', 'U'.repeat(MAX_USER_AGENT_LENGTH + 1)));
    expect(meta.userAgent).toHaveLength(MAX_USER_AGENT_LENGTH);
  });

  it('cuts an address that is longer than the log stores', () => {
    expect(metaOf(requestWith('9'.repeat(MAX_IP_LENGTH + 10), 'x')).ip).toHaveLength(MAX_IP_LENGTH);
  });
});
