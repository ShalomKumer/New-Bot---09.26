/// <reference types="node" />
import { render } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ComponentType } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { expectRecordMatches } from '../../test/assetRecord.js';
import { STROKE_WIDTH, type IconProps } from './Icon.js';
import * as icons from './icons.js';

// Iron rule C2 (docs/compliance.md): the icons are Tabler's (MIT), with the licence kept beside the files and each component
// drawn from the path data of its file, so a component cannot drift from the set the user approved.
// Read from disk: the originals are not imported by the code, only compared with it.
const folder = join(__dirname, 'tabler');
const files = readdirSync(folder).filter((name) => name.endsWith('.svg'));

/** `arrow-left` is `ArrowLeftIcon`. */
const componentName = (file: string): string =>
  file
    .replace(/\.svg$/, '')
    .split('-')
    .map((part) => (part[0] as string).toUpperCase() + part.slice(1))
    .join('') + 'Icon';

/** The path data of an original, without the empty box every file starts with. */
const pathsOf = (svg: string): string[] =>
  [...svg.matchAll(/<path\b([^>]*?)\/>/g)]
    .map((match) => match[1] as string)
    .filter((attributes) => !/stroke="none"/.test(attributes))
    .map((attributes) => /\bd="([^"]+)"/.exec(attributes)?.[1] ?? '');

const exported = icons as unknown as Readonly<Record<string, ComponentType<IconProps>>>;

describe('the icons of the DNA (iron rule C2)', () => {
  it('keeps the licence of the set beside the files: the MIT License of Tabler', () => {
    const licence = readFileSync(join(folder, 'LICENSE'), 'utf-8');

    expect(licence).toMatch(/^MIT License/);
    expect(licence).toMatch(/Copyright \(c\) \d{4}-\d{4} Paweł Kuna/);
    expect(licence).toContain('Permission is hereby granted, free of charge');
  });

  it('lists every file of the folder in SOURCE.md with the SHA-256 it has, and nothing else', () => {
    expectRecordMatches(folder, readFileSync(join(folder, 'SOURCE.md'), 'utf-8'));
  });

  it('has a component for each file and a file for each component', () => {
    expect(Object.keys(icons).sort()).toEqual(files.map(componentName).sort());
  });

  it('keeps to the outline set: every file is only lines (no fill, no colour, no script, no link)', () => {
    for (const file of files) {
      const svg = readFileSync(join(folder, file), 'utf-8');

      expect([file, svg]).toEqual([file, expect.stringContaining('stroke="currentColor"')]);
      expect(svg).toMatch(/viewBox="0 0 24 24"/);
      expect(svg).toMatch(/stroke-width="2"/);
      expect(svg).not.toMatch(/<script|<style|\bon[a-z]+=|href=|url\(|#[0-9a-fA-F]{3,6}\b/);
    }
  });

  describe.each(files.map((file) => [file, componentName(file)] as const))('%s', (file, name) => {
    const Component = exported[name] as ComponentType<IconProps>;

    it('draws the same paths as the original', () => {
      const original = pathsOf(readFileSync(join(folder, file), 'utf-8'));
      const { container } = render(<Component />);
      const drawn = [...container.querySelectorAll('path')].map((path) => path.getAttribute('d'));

      expect(original.length).toBeGreaterThan(0);
      expect(drawn).toEqual(original);
    });

    it('is decoration beside a word: hidden from assistive technology and not focusable', () => {
      const { container } = render(<Component />);
      const svg = container.querySelector('svg');

      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg).toHaveAttribute('focusable', 'false');
    });
  });

  it('draws in the colour of the text around it, on the 24 px grid, with the site-wide line width', () => {
    const { container } = render(<icons.CheckIcon />);
    const svg = container.querySelector('svg');

    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
    expect(svg).toHaveAttribute('stroke', 'currentColor');
    expect(svg).toHaveAttribute('fill', 'none');
    expect(svg).toHaveAttribute('stroke-width', String(STROKE_WIDTH));
  });

  it('gives way to a size of the caller’s own instead of fighting it with its default', () => {
    const { container } = render(<icons.CheckIcon className="size-6 p-1" />);
    const classes = container.querySelector('svg')?.getAttribute('class') ?? '';

    expect(classes.split(' ')).toContain('size-6');
    expect(classes).not.toContain('size-[1.25em]');
    // A size under a variant counts too (`md:size-8`).
    const { container: sized } = render(<icons.CheckIcon className="md:size-8" />);
    expect(sized.querySelector('svg')?.getAttribute('class')).not.toContain('size-[1.25em]');
  });

  it('follows the size of the text, and takes a class and an accessible name when it stands alone', () => {
    const { container } = render(
      <icons.CheckIcon className="text-brand" aria-hidden={false} aria-label="תקין" />,
    );
    const svg = container.querySelector('svg');

    expect(svg).toHaveClass('size-[1.25em]', 'text-brand');
    expect(svg).toHaveAttribute('aria-hidden', 'false');
    expect(svg).toHaveAttribute('aria-label', 'תקין');
  });

  // In Hebrew an icon that points a way is mirrored: back, sign out and a link that leaves the site (docs/design.md, "Icons").
  it('mirrors in a right-to-left page exactly the icons that point a way', () => {
    const mirrored = Object.entries(exported)
      .filter(([, Component]) => {
        const { container } = render(<Component />);
        return container.querySelector('svg')?.classList.contains('rtl:-scale-x-100') === true;
      })
      .map(([name]) => name);

    expect(mirrored.sort()).toEqual(['ArrowLeftIcon', 'ExternalLinkIcon', 'LogoutIcon']);
  });

  it('renders every icon without a warning from React (no repeated key)', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const Component of Object.values(exported)) render(<Component />);

    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
