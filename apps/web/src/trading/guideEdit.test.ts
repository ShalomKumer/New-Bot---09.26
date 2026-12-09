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

  it('names one step in a query of its own, apart from the flow’s step that is inside the encoded way back', () => {
    const path = guideEditPath('binance', '/strategies/bot-1/start?exchange=binance&step=3', 's2');
    const params = new URL(path, 'https://site.test').searchParams;

    expect(params.get('step')).toBe('s2');
    expect(safeGuideReturn(params.get('return'))).toBe(
      '/strategies/bot-1/start?exchange=binance&step=3',
    );
  });

  it('encodes a step id that is not plain, so it can never add a query of its own', () => {
    const path = guideEditPath('binance', '/strategies/bot-1/start', 'a&return=/account');
    const params = new URL(path, 'https://site.test').searchParams;

    expect(params.get('step')).toBe('a&return=/account');
    expect(params.getAll('return')).toEqual(['/strategies/bot-1/start']);
  });

  it('has no step in the address when none is given', () => {
    expect(guideEditPath('binance', '/strategies/bot-1/start')).not.toContain('step=');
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
