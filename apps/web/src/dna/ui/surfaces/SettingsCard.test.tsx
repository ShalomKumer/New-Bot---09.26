import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UserIcon } from '../../icons/icons.js';
import { SettingsCard } from './SettingsCard.js';

describe('SettingsCard (the DNA)', () => {
  it('is a region named by its heading, with the picture not read and the content under it', () => {
    render(
      <SettingsCard title="פרטים" icon={<UserIcon />}>
        <p>השם והכתובת</p>
      </SettingsCard>,
    );

    const region = screen.getByRole('region', { name: 'פרטים' });
    expect(region).toHaveTextContent('השם והכתובת');
    expect(region.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('heading', { level: 2, name: 'פרטים' })).toBeInTheDocument();
  });

  it('has a heading that can be given focus by the index (and shows no ring of its own)', () => {
    render(
      <SettingsCard title="סיסמה" icon={<UserIcon />}>
        <p>x</p>
      </SettingsCard>,
    );

    const heading = screen.getByRole('heading', { name: 'סיסמה' });
    heading.focus();
    expect(heading).toHaveFocus();
    expect(heading).toHaveAttribute('data-section-heading');
    expect(heading.className).toContain('outline-none');
  });

  it('can be a third-level heading where the page has another heading between', () => {
    render(
      <SettingsCard title="סיסמה" icon={<UserIcon />} headingLevel={3}>
        <p>x</p>
      </SettingsCard>,
    );

    expect(screen.getByRole('heading', { level: 3, name: 'סיסמה' })).toBeInTheDocument();
  });

  it('gives two cards two different headings ids', () => {
    render(
      <>
        <SettingsCard title="א" icon={<UserIcon />}>
          <p>x</p>
        </SettingsCard>
        <SettingsCard title="ב" icon={<UserIcon />}>
          <p>x</p>
        </SettingsCard>
      </>,
    );

    const ids = screen.getAllByRole('heading').map((heading) => heading.id);
    expect(new Set(ids).size).toBe(2);
  });
});
