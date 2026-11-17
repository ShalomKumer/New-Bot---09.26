/// <reference types="node" />
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../../test/render.js';
import { SignInCard } from './SignInCard.js';
import { SignInPage } from './SignInPage.js';

const renderPage = (props: { mood?: 'calm' | 'sad' | 'cheer' } = {}) =>
  renderApp(
    <Routes>
      <Route
        path="/"
        element={
          <SignInPage title="התחברות" {...props}>
            <label>
              אימייל
              <input type="email" />
            </label>
            <label>
              סיסמה
              <input type="password" autoComplete="current-password" />
            </label>
          </SignInPage>
        }
      />
    </Routes>,
  );

describe('SignInCard (docs/design/auth.md, round 1 and rules 1 to 3)', () => {
  it('is one clean, straight card, 448 px wide at most, with the page’s one heading in the display face', () => {
    renderPage();

    const heading = screen.getByRole('heading', { level: 1, name: 'התחברות' });
    const card = heading.parentElement as HTMLElement;
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(card).toHaveClass('rounded-card', 'border', 'bg-surface', 'shadow-(--sh-card)');
    expect(card.closest('.max-w-md')).not.toBeNull();
    expect(heading).toHaveClass('font-display', 'text-title');
    // Never a sticker: nothing leans, no tape (rule 1).
    expect(card.className).not.toMatch(/rotate|before:/);
  });

  it('has Or peeking over the top edge of the card, inside it, and nowhere else on the page', () => {
    renderPage();

    const card = screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;
    const peeks = document.querySelectorAll('[data-or="peek"]');
    expect(peeks).toHaveLength(1);
    expect(card).toContainElement(peeks[0] as HTMLElement);
    expect(card).toHaveClass('relative');
    // The header's mark is the only other Or, and it is not the large pose.
    expect(document.querySelectorAll('[data-or="mark"]')).toHaveLength(1);
  });

  it('leaves room above the card for the head: 202 px, 168 on a narrow screen', () => {
    renderPage();

    const room = screen.getByRole('heading', { level: 1 }).parentElement
      ?.parentElement as HTMLElement;
    expect(room).toHaveClass('mt-[168px]', 'min-[480px]:mt-[202px]');
  });

  it('hands the mood to Or, and keeps it hidden from assistive technology', () => {
    renderPage({ mood: 'sad' });

    const peek = document.querySelector('[data-or="peek"]') as HTMLElement;
    expect(peek).toHaveAttribute('data-mood', 'sad');
    expect(peek).toHaveAttribute('aria-hidden', 'true');
  });

  it('makes Or look at the fields of the card and shut its eyes for the password', async () => {
    renderPage();
    const peek = document.querySelector('[data-or="peek"]') as HTMLElement;

    await userEvent.click(screen.getByLabelText('אימייל'));
    expect(peek).toHaveAttribute('data-shut', 'false');
    await userEvent.click(screen.getByLabelText('סיסמה'));
    expect(peek).toHaveAttribute('data-shut', 'true');
  });

  it('makes a heading the route focus can land on', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1 })).toHaveAttribute('tabindex', '-1');
  });

  it('works on its own too, without the page around it', () => {
    renderApp(<SignInCard title="כותרת">גוף</SignInCard>);

    expect(screen.getByRole('heading', { name: 'כותרת' })).toBeInTheDocument();
    expect(screen.getByText('גוף')).toBeInTheDocument();
  });
});

describe('the gate size (the home page of a visitor, docs/design/home.md, round 1)', () => {
  it('is the same card and the same Or, 640 px wide, with the heading as large as a page title', () => {
    renderApp(
      <SignInCard title="מסחר אוטומטי" size="gate">
        גוף
      </SignInCard>,
    );

    const heading = screen.getByRole('heading', { level: 1, name: 'מסחר אוטומטי' });
    const card = heading.parentElement as HTMLElement;
    expect(card.closest('.max-w-\\[640px\\]')).not.toBeNull();
    expect(card.closest('.max-w-md')).toBeNull();
    expect(heading).toHaveClass('font-display', 'text-display');
    expect(heading).not.toHaveClass('text-title');
    expect(card).toHaveClass('rounded-card', 'border', 'bg-surface');
    expect(document.querySelectorAll('[data-or="peek"]')).toHaveLength(1);
    // The room for the head is the same as on the sign-in pages.
    expect(card.closest('.mt-\\[168px\\]')).not.toBeNull();
  });

  it('leaves the size of the sign-in pages as it was when no size is given', () => {
    renderApp(<SignInCard title="כותרת">גוף</SignInCard>);

    const heading = screen.getByRole('heading', { level: 1, name: 'כותרת' });
    expect(heading.parentElement?.closest('.max-w-md')).not.toBeNull();
    expect(heading).toHaveClass('text-title');
    expect(heading).not.toHaveClass('text-display');
  });
});

describe('the arrival of the page', () => {
  it('moves the card and Or together, as one element, with the spring', () => {
    renderPage();

    const room = screen.getByRole('heading', { level: 1 }).parentElement
      ?.parentElement as HTMLElement;
    const peek = document.querySelector('[data-or="peek"]') as HTMLElement;
    expect(room).toHaveClass('page-arrive');
    expect(room).toContainElement(peek);
  });

  it('does not fade: the card never fades on its own, so the character is never seen whole', () => {
    const tokens = readFileSync(join(__dirname, '..', 'tokens.css'), 'utf-8');
    const frames = /@keyframes page-arrive \{([^}]*\{[^}]*\}[^}]*)\}/.exec(tokens)?.[1] ?? '';

    expect(frames).toMatch(/translate/);
    expect(frames).not.toMatch(/opacity/);
    expect(tokens).toMatch(
      /@utility page-arrive \{\s*animation: page-arrive var\(--dur-slow\) var\(--ease-spring\) both;/,
    );
  });
});
