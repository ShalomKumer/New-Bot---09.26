/// <reference types="node" />
import { screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast, readTokens } from '../../test/colors.js';
import { renderApp } from '../../test/render.js';
import { GoogleButton } from './GoogleButton.js';
import { OrDivider } from './OrDivider.js';

const tokens = readFileSync(join(__dirname, '..', 'tokens.css'), 'utf-8');
const light = {
  ...readTokens(tokens, /^@theme\s*\{/m),
  ...readTokens(tokens, /^\[data-look='dna'\]\s*\{/m),
};
const dark = {
  ...readTokens(tokens, /^\.dark\s*\{/m),
  ...readTokens(tokens, /^\.dark \[data-look='dna'\]/m),
};

describe('GoogleButton (docs/design/auth.md, round 1)', () => {
  it('is a link to the API, which sends the browser on to Google: a full-page redirect, never a script of theirs', () => {
    renderApp(<GoogleButton />);

    const link = screen.getByRole('link', { name: 'המשך עם Google' });
    expect(link).toHaveAttribute('href', 'https://api.test/api/auth/google');
    expect(link.getAttribute('target')).toBeNull();
  });

  it('wears Google’s colours for the theme, never the site’s orange: the fill, the 1 px edge and the text are tokens of their own', () => {
    renderApp(<GoogleButton />);

    const link = screen.getByRole('link', { name: 'המשך עם Google' });
    expect(link).toHaveClass('bg-gsi-fill', 'border-gsi-line', 'text-gsi-text', 'border');
    expect(link.className).not.toMatch(/cta|brand|accent/);
  });

  it('keeps Google’s own values for the light and the dark theme (checked against their branding guidelines, 2026-11-15)', () => {
    const hex = (rgb: readonly number[]) =>
      `#${rgb.map((n) => n.toString(16).padStart(2, '0')).join('')}`;

    expect([light['gsi-fill'], light['gsi-line'], light['gsi-text']].map((c) => hex(c!))).toEqual([
      '#ffffff',
      '#747775',
      '#1f1f1f',
    ]);
    expect([dark['gsi-fill'], dark['gsi-line'], dark['gsi-text']].map((c) => hex(c!))).toEqual([
      '#131314',
      '#8e918f',
      '#e3e3e3',
    ]);
  });

  it('reads its text at 4.5:1 and its edge at 3:1 against the page and the card, in both themes', () => {
    for (const theme of [light, dark]) {
      expect(contrast(theme['gsi-text']!, theme['gsi-fill']!)).toBeGreaterThanOrEqual(4.5);
      for (const ground of ['bg', 'surface']) {
        expect(contrast(theme['gsi-line']!, theme[ground]!)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('is 52 px high at least, keeps Google’s spacing (12 px before the G, 10 after it), and hides the G from a screen reader', () => {
    const { container } = renderApp(<GoogleButton />);

    const link = screen.getByRole('link', { name: 'המשך עם Google' });
    expect(link).toHaveClass('min-h-(--h-button)', 'px-3', 'gap-2.5');
    const logo = container.querySelector('svg') as SVGElement;
    expect(logo).toHaveAttribute('aria-hidden', 'true');
    expect(logo).toHaveClass('size-5');
  });

  it('keeps the G in Google’s four colours, unchanged', () => {
    const { container } = renderApp(<GoogleButton />);

    const fills = [...container.querySelectorAll('svg path')].map((path) =>
      path.getAttribute('fill'),
    );
    expect(fills).toEqual(['#4285F4', '#34A853', '#FBBC05', '#EA4335']);
  });
});

describe('OrDivider', () => {
  it('is the word between two hairlines, which a screen reader does not see', () => {
    const { container } = renderApp(<OrDivider />);

    expect(container).toHaveTextContent('או');
    const lines = container.querySelectorAll('span.h-px');
    expect(lines).toHaveLength(2);
    for (const line of lines) expect(line).toHaveAttribute('aria-hidden', 'true');
  });
});
