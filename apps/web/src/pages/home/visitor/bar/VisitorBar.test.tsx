import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HOME_BAR_SECTIONS,
  HOME_BAR_WORDS,
  HOME_HEADINGS,
  HOME_SECTION_IDS,
} from '../../../../home/content.js';
import { renderApp } from '../../../../test/render.js';
import { VisitorBar } from './VisitorBar.js';

beforeEach(() => {
  document.documentElement.classList.remove('dark');
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The bar over the headings it links to: the same ids as the page's, each a heading the focus can land on. */
const renderBar = () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  renderApp(
    <Routes>
      <Route
        path="/"
        element={
          <>
            <VisitorBar />
            <main>
              {HOME_BAR_SECTIONS.map((section) => (
                <h2 key={section} id={HOME_SECTION_IDS[section]} tabIndex={-1}>
                  {HOME_HEADINGS[section]}
                </h2>
              ))}
            </main>
          </>
        }
      />
      <Route path="/login" element={<p>דף ההתחברות</p>} />
    </Routes>,
  );
  return { scroll };
};

const menuButton = () => screen.getByRole('button', { name: HOME_BAR_WORDS.menu });
const sectionLinks = (root: HTMLElement) =>
  within(root)
    .getAllByRole('link')
    .filter((link) => link.getAttribute('href')?.startsWith('#'));

describe('VisitorBar (docs/design/home.md, "The opening of 2026-12-10")', () => {
  it('is the page’s one banner, a navigation named "ראשי", with Or’s mark and the site’s name as a link home', () => {
    renderBar();

    expect(screen.getAllByRole('banner')).toHaveLength(1);
    const nav = screen.getByRole('navigation', { name: 'ראשי' });
    const home = within(nav).getByRole('link', { name: 'מסחר אוטומטי' });
    expect(home).toHaveAttribute('href', '/');
    expect(home.querySelector('[data-or="mark"]')).not.toBeNull();
  });

  it('floats at the top and stays there, as a clean card', () => {
    renderBar();

    expect(screen.getByRole('banner')).toHaveClass('sticky', 'top-0');
    // The mark that makes the page keep 104 px above what it scrolls to (`globals.css`), so a focused element is never under the bar.
    expect(screen.getByRole('banner')).toHaveAttribute('data-visitor-bar');
    expect(screen.getByRole('navigation', { name: 'ראשי' })).toHaveClass(
      'rounded-dialog',
      'border',
      'bg-surface',
    );
  });

  it('has the way in at every width: "התחברות" to the sign-in and the orange "הרשמה" to the registration, 44 px high', () => {
    renderBar();
    const nav = within(screen.getByRole('navigation', { name: 'ראשי' }));

    const signIn = nav.getByRole('link', { name: HOME_BAR_WORDS.signIn });
    const register = nav.getByRole('link', { name: HOME_BAR_WORDS.register });
    expect(signIn).toHaveAttribute('href', '/login');
    expect(register).toHaveAttribute('href', '/register');
    for (const link of [signIn, register]) expect(link).toHaveClass('min-h-11');
    // One filled button on the screen (rule 9 of docs/design.md): the registration. The sign-in is a word of the bar.
    expect(register).toHaveClass('bg-cta');
    expect(signIn).not.toHaveClass('bg-cta');
  });

  it('carries the sections as real links to the page’s headings, in a list of their own that shows from 880 px', () => {
    renderBar();

    const list = screen.getByRole('list', { name: HOME_BAR_WORDS.sections });
    expect(list).toHaveClass('hidden', 'min-[880px]:flex');
    const links = within(list).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(
      HOME_BAR_SECTIONS.map((section) => HOME_HEADINGS[section]),
    );
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      HOME_BAR_SECTIONS.map((section) => `#${HOME_SECTION_IDS[section]}`),
    );
  });

  it('turns the theme with its button in the bar, which leaves the bar under 360 px', async () => {
    renderBar();
    const nav = within(screen.getByRole('navigation', { name: 'ראשי' }));

    const button = nav.getByRole('button', { name: 'מצב כהה' });
    expect(button.parentElement).toHaveClass('max-[359px]:hidden');
    await userEvent.click(button);
    expect(document.documentElement).toHaveClass('dark');
  });

  it('keeps a menu button that shows below 880 px and says whether the menu is open and what it holds', async () => {
    renderBar();

    expect(menuButton()).toHaveClass('min-[880px]:hidden');
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
    expect(menuButton()).toHaveAttribute('aria-controls', 'visitor-menu');
    expect(document.getElementById('visitor-menu')).toBeNull();

    await userEvent.click(menuButton());

    expect(menuButton()).toHaveAttribute('aria-expanded', 'true');
    const menu = document.getElementById('visitor-menu') as HTMLElement;
    expect(menu).toHaveAttribute('role', 'list');
    expect(menu).toHaveClass('min-[880px]:hidden');
    expect(sectionLinks(menu).map((link) => link.textContent)).toEqual(
      HOME_BAR_SECTIONS.map((section) => HOME_HEADINGS[section]),
    );
  });

  it('holds the theme switch in the menu as a row that shows only under 360 px, and it turns the theme too', async () => {
    renderBar();
    await userEvent.click(menuButton());
    const menu = within(document.getElementById('visitor-menu') as HTMLElement);

    const row = menu.getByRole('button', { name: 'מצב כהה' });
    expect(row.closest('li')).toHaveClass('min-[360px]:hidden');
    await userEvent.click(row);
    expect(document.documentElement).toHaveClass('dark');
    expect(menu.getByRole('button', { name: 'מצב בהיר' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('puts the focus on the heading it jumps to, scrolls it to the top, and shuts the menu (a jump on one page is no navigation)', async () => {
    const { scroll } = renderBar();
    await userEvent.click(menuButton());
    const menu = document.getElementById('visitor-menu') as HTMLElement;

    const link = within(menu).getByRole('link', { name: HOME_HEADINGS.facts });
    await userEvent.click(link);

    const heading = document.getElementById(HOME_SECTION_IDS.facts);
    expect(heading).toHaveFocus();
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(document.getElementById('visitor-menu')).toBeNull();
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('jumps from the bar’s own links too, and leaves a click that opens a new tab to the browser', async () => {
    const { scroll } = renderBar();
    const list = screen.getByRole('list', { name: HOME_BAR_WORDS.sections });
    const user = userEvent.setup();

    await user.keyboard('{Control>}');
    await user.click(within(list).getByRole('link', { name: HOME_HEADINGS.how }));
    await user.keyboard('{/Control}');
    expect(scroll).not.toHaveBeenCalled();
    expect(document.getElementById(HOME_SECTION_IDS.how)).not.toHaveFocus();

    await user.click(within(list).getByRole('link', { name: HOME_HEADINGS.faq }));
    expect(document.getElementById(HOME_SECTION_IDS.faq)).toHaveFocus();
  });

  it('closes on Escape and gives the focus back to its button, and on a tap outside the bar', async () => {
    renderBar();
    await userEvent.click(menuButton());

    await userEvent.keyboard('{Escape}');
    expect(document.getElementById('visitor-menu')).toBeNull();
    expect(menuButton()).toHaveFocus();

    await userEvent.click(menuButton());
    expect(document.getElementById('visitor-menu')).not.toBeNull();
    await userEvent.click(document.body);
    expect(document.getElementById('visitor-menu')).toBeNull();
  });

  it('draws the menu’s button differently while the menu is open (the bars become a cross)', async () => {
    renderBar();
    const shut = menuButton().innerHTML;

    await userEvent.click(menuButton());

    expect(menuButton().innerHTML).not.toBe(shut);
    await userEvent.click(menuButton());
    expect(menuButton().innerHTML).toBe(shut);
  });

  it('goes to the sign-in page with the link, and leaves no session control on the bar', async () => {
    renderBar();

    expect(screen.queryByRole('button', { name: 'התנתקות' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: HOME_BAR_WORDS.signIn }));
    expect(screen.getByText('דף ההתחברות')).toBeInTheDocument();
  });
});
