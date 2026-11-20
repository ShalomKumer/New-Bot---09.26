import { describe, expect, it } from 'vitest';
import { exchangeOfEditPath, guideEditPath, safeGuideReturn } from './guideEdit.js';

describe('the way to the guide editor and back', () => {
  it('carries the screen the operator left, with its query, in the address', () => {
    const path = guideEditPath('binance', '/strategies/bot-1/start?exchange=binance&step=3');

    expect(path).toBe(
      '/guides/binance/edit?return=%2Fstrategies%2Fbot-1%2Fstart%3Fexchange%3Dbinance%26step%3D3',
    );
    const returned = new URL(path, 'https://site.test').searchParams.get('return');
    expect(safeGuideReturn(returned)).toBe('/strategies/bot-1/start?exchange=binance&step=3');
  });

  it.each([
    '/strategies/bot-1/start',
    '/strategies/bot-1/start?exchange=binance&step=connect',
    '/bots/conn-1/switch-account?exchange=binance&step=2',
  ])('comes back to %s', (path) => {
    expect(safeGuideReturn(path)).toBe(path);
  });

  it.each([
    null,
    '',
    'https://evil.example/strategies/a/start',
    '//evil.example/strategies/a/start',
    '/\\evil.example',
    '/strategies/a/start/../../account',
    '/account',
    '/strategies/new',
    '/strategies/a/start?exchange=binance&step=3#x',
    '/strategies/a/start?next=https://evil.example',
    '/strategies/a/start?x=<script>',
    `/strategies/a/start?${'a'.repeat(400)}`,
    'javascript:alert(1)',
  ])('does not follow %s', (raw) => {
    expect(safeGuideReturn(raw)).toBeNull();
  });

  it('names only an exchange the site knows', () => {
    expect(exchangeOfEditPath('binance')).toBe('binance');
    expect(exchangeOfEditPath('nope')).toBeNull();
    expect(exchangeOfEditPath(undefined)).toBeNull();
  });
});
