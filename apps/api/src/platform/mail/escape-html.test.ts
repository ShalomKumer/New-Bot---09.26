import { describe, expect, it } from 'vitest';
import { escapeHtml } from './escape-html.js';

describe('escapeHtml', () => {
  it('neutralises every character that can open or close markup', () => {
    expect(escapeHtml(`<script>alert("x")</script> & 'y'`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;',
    );
  });

  it('escapes the ampersand first, so an existing entity is not half-decoded', () => {
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
  });

  it('leaves Hebrew and plain text untouched', () => {
    expect(escapeHtml('שלום BTC 1D')).toBe('שלום BTC 1D');
    expect(escapeHtml('')).toBe('');
  });
});
