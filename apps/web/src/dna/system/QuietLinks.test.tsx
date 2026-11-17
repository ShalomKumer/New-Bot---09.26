import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../../test/render.js';
import { QuietLinks } from './QuietLinks.js';

describe('QuietLinks (docs/design/system-pages.md, round 1)', () => {
  it('is a list of plain links, each 44 px high, and none of them a button', () => {
    renderApp(
      <QuietLinks
        links={[
          { to: '/help', label: 'עזרה' },
          { to: '/contact', label: 'יצירת קשר' },
        ]}
      />,
    );

    expect(screen.getByRole('list')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'עזרה' })).toHaveAttribute('href', '/help');
    expect(screen.getByRole('link', { name: 'יצירת קשר' })).toHaveClass('min-h-11');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
