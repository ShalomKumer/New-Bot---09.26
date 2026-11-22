import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '../../api/http.js';
import { renderApp } from '../../test/render.js';
import { LoadErrorCard } from './LoadErrorCard.js';

const retryButton = () => screen.queryByRole('button', { name: 'נסו שוב' });
const homeLink = () => screen.queryByRole('link', { name: 'לדף הבית' });

describe('LoadErrorCard (docs/design/system-pages.md, decision of 2026-11-22)', () => {
  it('has sad Or over the card in every case, as decoration, in a card that is centred on the page it is in', () => {
    const { container } = renderApp(<LoadErrorCard error={new NetworkError()} />);

    const root = container.querySelector('[data-load-error]') as HTMLElement;
    expect(root).toHaveClass('mx-auto', 'w-full', 'max-w-md');
    const or = root.querySelector('[data-or="peek"]') as HTMLElement;
    expect(or).toHaveAttribute('data-mood', 'sad');
    expect(or).toHaveAttribute('aria-hidden', 'true');
    // Room above the card for the head, and the picture belongs to the card.
    expect(root.className).toMatch(/mt-\[168px\]/);
    expect(or.closest('.relative')).toHaveClass('rounded-card');
  });

  it('shows the words of the error’s code in one plain alert, and never what the server said (S4)', () => {
    const { container } = renderApp(
      <LoadErrorCard
        error={new ApiError(500, 'INTERNAL_ERROR', 'MongoServerError at /srv/app/db.js:41')}
        onRetry={() => undefined}
      />,
    );

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(container).not.toHaveTextContent('Mongo');
    expect(container).not.toHaveTextContent('INTERNAL_ERROR');
  });

  it('calls the retry it was given and does nothing else: where focus goes is the page’s to decide', () => {
    const onRetry = vi.fn();
    renderApp(
      <main>
        <h1 tabIndex={-1}>כותרת העמוד</h1>
        <LoadErrorCard error={new NetworkError()} onRetry={onRetry} />
      </main>,
    );

    fireEvent.click(retryButton() as HTMLElement);

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus();
  });

  it('is orange by default: the retry is the one orange button and the way home a plain link; without a retry the way home is the button', () => {
    const { unmount } = renderApp(
      <LoadErrorCard error={new NetworkError()} onRetry={() => undefined} />,
    );
    expect(retryButton()).toHaveClass('bg-cta');
    expect(homeLink()).not.toHaveClass('bg-cta');
    unmount();

    renderApp(<LoadErrorCard error={new ApiError(429, 'ACCOUNT_LOCKED', 'x')} />);
    expect(retryButton()).toBeNull();
    expect(homeLink()).toHaveClass('bg-cta');
  });

  it('is an outline when the page has an orange button of its own (`quiet`): not one orange thing in the card', () => {
    const { container, unmount } = renderApp(
      <LoadErrorCard error={new NetworkError()} onRetry={() => undefined} quiet />,
    );
    expect(container.querySelector('.bg-cta')).toBeNull();
    expect(retryButton()).toHaveClass('border-line-strong');
    unmount();

    const locked = renderApp(
      <LoadErrorCard error={new ApiError(429, 'ACCOUNT_LOCKED', 'x')} quiet />,
    );
    expect(locked.container.querySelector('.bg-cta')).toBeNull();
    expect(homeLink()).toHaveAttribute('href', '/');
  });

  it('leaves out the way home where it would lead nowhere (the home page), with a retry and without one', () => {
    const { unmount } = renderApp(
      <LoadErrorCard error={new NetworkError()} onRetry={() => undefined} withHomeLink={false} />,
    );
    expect(retryButton()).not.toBeNull();
    expect(homeLink()).toBeNull();
    unmount();

    const { container } = renderApp(
      <LoadErrorCard error={new ApiError(429, 'ACCOUNT_LOCKED', 'x')} withHomeLink={false} />,
    );
    expect(retryButton()).toBeNull();
    expect(homeLink()).toBeNull();
    // Only the alert is left: the words say what happened and nothing offers a try that would count.
    expect(container.querySelectorAll('button, a')).toHaveLength(0);
  });

  it('has no disabled control', () => {
    const { container } = renderApp(
      <LoadErrorCard error={new NetworkError()} onRetry={() => undefined} />,
    );

    expect(container.querySelector('[disabled]')).toBeNull();
  });
});
