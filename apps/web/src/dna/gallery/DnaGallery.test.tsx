import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App.js';
import { AnnouncerProvider } from '../../contexts/AnnouncerContext.js';
import { ThemeProvider } from '../../contexts/ThemeContext.js';
import { createFakeAdminAuditClient } from '../../test/fakeAdminAuditClient.js';
import { createFakeAdminConsentsClient } from '../../test/fakeAdminConsentsClient.js';
import { createFakeAdminMessagesClient } from '../../test/fakeAdminMessagesClient.js';
import { createFakeAdminUsersClient } from '../../test/fakeAdminUsersClient.js';
import { createFakeAuthClient } from '../../test/fakeAuthClient.js';
import { createFakeBotsClient } from '../../test/fakeBotsClient.js';
import { createFakeBotCheckClient } from '../../test/fakeBotCheckClient.js';
import { createFakeContactClient } from '../../test/fakeContactClient.js';
import { createFakeProposalsClient } from '../../test/fakeProposalsClient.js';
import { createFakeHeldOrdersClient } from '../../test/fakeHeldOrdersClient.js';
import { createFakeExchangeStatusClient } from '../../test/fakeExchangeStatusClient.js';
import {
  createFakeAdminBotNumbersClient,
  createFakeBotNumbersClient,
} from '../../test/fakeBotNumbersClient.js';
import { createFakeStrategySignalsClient } from '../../test/fakeStrategySignalsClient.js';
import { createFakeBotTradesClient } from '../../test/fakeBotTradesClient.js';
import { createFakeThreadsClient } from '../../test/fakeThreadsClient.js';
import { DnaGallery } from './DnaGallery.js';

beforeEach(() => {
  document.documentElement.classList.remove('dark');
  window.localStorage.clear();
});

describe('DnaGallery', () => {
  const renderGallery = () =>
    render(
      <MemoryRouter>
        <ThemeProvider>
          <AnnouncerProvider>
            <DnaGallery />
          </AnnouncerProvider>
        </ThemeProvider>
      </MemoryRouter>,
    );

  it('is one page in the new look with one h1 and a section for each part of the DNA', () => {
    renderGallery();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual([
      'צבעים',
      'טיפוגרפיה',
      'כפתורים',
      'שדות',
      'הודעות וסימונים',
      'כרטיסים ומדבקות',
      'הדמות Or',
      'עמודי מערכת',
      'הגדרות חשבון',
      'דפי המסחר',
      'כלי המפעיל',
      'מסכי המפעיל',
      'אייקונים',
    ]);
    expect(screen.getByRole('main')).toBeInTheDocument();
  });

  it('shows all 35 icons of the set, each in a list item with its name', () => {
    renderGallery();

    const section = screen.getByRole('region', { name: 'אייקונים' });
    expect(section.querySelectorAll('li')).toHaveLength(35);
    expect(section.querySelectorAll('li svg[aria-hidden="true"]')).toHaveLength(35);
  });

  it('turns the whole page to the dark theme with its own button', async () => {
    renderGallery();

    await userEvent.click(screen.getByRole('button', { name: 'מצב כהה' }));
    expect(document.documentElement).toHaveClass('dark');
    await userEvent.click(screen.getByRole('button', { name: 'מצב בהיר' }));
    expect(document.documentElement).not.toHaveClass('dark');
  });

  describe('what a page of the DNA must hold, checked on the page that shows it all', () => {
    it('names every control and repeats no id', () => {
      const { container } = renderGallery();

      for (const control of container.querySelectorAll('input, select, textarea')) {
        const named =
          (control as HTMLInputElement).labels?.length ||
          control.getAttribute('aria-label') ||
          control.getAttribute('aria-labelledby');
        expect([control.outerHTML.slice(0, 80), Boolean(named)]).toEqual([
          control.outerHTML.slice(0, 80),
          true,
        ]);
      }
      const ids = [...container.querySelectorAll('[id]')].map((element) => element.id);
      expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
    });

    it('never uses the disabled attribute, and cuts no text (no maxlength)', () => {
      const { container } = renderGallery();

      expect(container.querySelectorAll('[disabled]')).toHaveLength(0);
      expect(container.querySelectorAll('[maxlength]')).toHaveLength(0);
    });

    it('hides every icon from assistive technology', () => {
      const { container } = renderGallery();

      expect(
        [...container.querySelectorAll('svg')].filter(
          // The QR code is a picture with a name of its own, not an icon.
          (svg) => svg.getAttribute('aria-hidden') !== 'true' && svg.getAttribute('role') !== 'img',
        ),
      ).toEqual([]);
    });

    it('uses the red button only for a deletion (or its unavailable copy)', () => {
      const { container } = renderGallery();

      const orange = [...container.querySelectorAll('button')].filter((button) =>
        button.className.includes('bg-cta'),
      );
      const red = [...container.querySelectorAll('button')].filter((button) =>
        button.className.includes('bg-danger'),
      );
      // The gallery shows each state of each variant, so there are several orange and red buttons; the red ones are all about deleting.
      expect(orange.length).toBeGreaterThan(0);
      expect(red.every((button) => /מחיקת|מוחק|חסום/.test(button.textContent ?? ''))).toBe(true);
    });
  });
});

describe('the gallery’s route', () => {
  const renderApp = (route: string) =>
    render(
      <MemoryRouter initialEntries={[route]}>
        <App
          client={createFakeAuthClient()}
          botsClient={createFakeBotsClient()}
          adminUsersClient={createFakeAdminUsersClient()}
          adminAuditClient={createFakeAdminAuditClient()}
          adminConsentsClient={createFakeAdminConsentsClient()}
          contactClient={createFakeContactClient()}
          botCheckClient={createFakeBotCheckClient()}
          adminMessagesClient={createFakeAdminMessagesClient()}
          threadsClient={createFakeThreadsClient()}
          proposalsClient={createFakeProposalsClient()}
          heldOrdersClient={createFakeHeldOrdersClient()}
          exchangeStatusClient={createFakeExchangeStatusClient()}
          botNumbersClient={createFakeBotNumbersClient()}
          adminBotNumbersClient={createFakeAdminBotNumbersClient()}
          strategySignalsClient={createFakeStrategySignalsClient()}
          botTradesClient={createFakeBotTradesClient()}
        />
      </MemoryRouter>,
    );

  // `import.meta.env.DEV` is true while the tests run, as in `pnpm dev`; in a production build it is false, the route is not
  // registered, and the gallery's code is not in the bundle (checked by building: docs/design/foundations.md).
  it('is served at /dev/dna in development, to a visitor who is signed out', async () => {
    renderApp('/dev/dna');

    // The first render imports the gallery and its sections; on a busy machine that takes longer than the default second.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'גלריית העיצוב' }, { timeout: 15_000 }),
    ).toBeVisible();
  });
});
