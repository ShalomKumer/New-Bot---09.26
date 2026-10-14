import { describe, expect, it } from 'vitest';
import { loggableUrl, requestForLog } from './request-log.js';

describe('loggableUrl', () => {
  it('is the path and never the query string', () => {
    expect(loggableUrl('/api/auth/google/callback?code=SECRET&state=abc')).toBe(
      '/api/auth/google/callback',
    );
    expect(loggableUrl('/api/admin/users?q=someone%40example.com')).toBe('/api/admin/users');
  });

  it('leaves a path with no query as it is', () => {
    expect(loggableUrl('/api/bots/507f1f77bcf86cd799439011')).toBe(
      '/api/bots/507f1f77bcf86cd799439011',
    );
  });

  it("does not write down what was typed in place of a person's id", () => {
    expect(loggableUrl('/api/admin/users/someone%40example.com')).toBe('/api/admin/users/:id');
    expect(loggableUrl('/api/admin/users/507f1f77bcf86cd799439011?x=1')).toBe(
      '/api/admin/users/:id',
    );
  });

  it('masks it whatever the case of the path, since the router does not tell them apart', () => {
    expect(loggableUrl('/API/Admin/Users/TYPEDCASE%40example.com')).toBe('/api/admin/users/:id');
    expect(loggableUrl('/Api/ADMIN/users/x/extra')).toBe('/api/admin/users/:id/extra');
  });

  it('masks it when the request target is written in absolute form, or with doubled slashes', () => {
    expect(loggableUrl('http://example.com/api/admin/users/typed%40example.com?q=secretq')).toBe(
      '/api/admin/users/:id',
    );
    expect(loggableUrl('//api/admin/users//x')).toBe('/api/admin/users/:id');
  });

  it('has nothing for nothing', () => {
    expect(loggableUrl(undefined)).toBeUndefined();
  });
});

describe('requestForLog', () => {
  it('drops the query and the params, and keeps what an access log is for', () => {
    const logged = requestForLog({
      id: 7,
      method: 'GET',
      url: '/api/admin/users?q=secret',
      query: { q: 'secret' },
      params: { id: 'typed' },
      headers: { host: 'x' },
      remoteAddress: '::1',
      remotePort: 1234,
    } as never);

    expect(logged).toEqual({
      id: 7,
      method: 'GET',
      url: '/api/admin/users',
      headers: { host: 'x' },
      remoteAddress: '::1',
      remotePort: 1234,
    });
    expect(JSON.stringify(logged)).not.toContain('secret');
    expect(JSON.stringify(logged)).not.toContain('typed');
  });
});
