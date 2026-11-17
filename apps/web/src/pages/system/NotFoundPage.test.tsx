import { cleanup, screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { RequireAdmin } from '../../components/auth/guards.js';
import { NotFoundPage } from './NotFoundPage.js';

const card = () => screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;

describe('NotFoundPage (docs/design/system-pages.md, round 1 and round 2)', () => {
  const renderPage = () =>
    renderApp(
      <Routes>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>,
      { route: '/no/such/place' },
    );

  it('is the sign-in card: one heading, one sentence, the orange way home and two quiet links', () => {
    renderPage();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
    const inside = within(card());
    expect(inside.getByText('הכתובת הזו לא מובילה לשום מקום.')).toBeVisible();
    expect(inside.getByRole('link', { name: 'לדף הבית' })).toHaveAttribute('href', '/');
    expect(inside.getByRole('link', { name: 'לדף הבית' })).toHaveClass('bg-cta');
    expect(inside.getByRole('link', { name: 'עזרה' })).toHaveAttribute('href', '/help');
    expect(inside.getByRole('link', { name: 'יצירת קשר' })).toHaveAttribute('href', '/contact');
  });

  it('has one orange button in the card and no number and no sticker: the pages are siblings (rule 1)', () => {
    renderPage();

    expect(card().querySelectorAll('.bg-cta')).toHaveLength(1);
    expect(card()).not.toHaveTextContent('404');
    expect(card().className).not.toMatch(/rotate/);
  });

  it('has Or searching: sad, looking around once, and not sinking', () => {
    renderPage();

    const or = document.querySelector('[data-or="peek"]') as HTMLElement;
    expect(card()).toContainElement(or);
    expect(or).toHaveAttribute('data-mood', 'searching');
    expect(or.querySelector('.or-pupils')).toHaveClass('or-look-around');
    expect(or.querySelector('[data-reaction]')).toBeNull();
  });

  it('is in the shell: the bar, one main and the foot, and the tab says what happened', () => {
    renderPage();

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(document.title).toMatch(/^הדף לא נמצא/);
  });

  it('is the same page, word for word, for an address that is not there and for the admin area of a person who is not an admin', async () => {
    renderPage();
    const unknown = screen.getByRole('main').textContent;

    const client = createFakeAuthClient();
    client.me.mockResolvedValue(
      sampleUser({ role: 'user', emailVerified: true, twoFactorEnabled: true }),
    );
    cleanup();
    renderApp(
      <Routes>
        <Route element={<RequireAdmin />}>
          <Route path="/admin/users" element={<p>the people</p>} />
        </Route>
      </Routes>,
      { route: '/admin/users', client },
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeVisible();
    expect(screen.getByRole('main').textContent).toBe(unknown);
    expect(screen.queryByText('the people')).toBeNull();
  });
});
