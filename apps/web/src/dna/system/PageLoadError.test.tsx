import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '../../api/http.js';
import { renderApp } from '../../test/render.js';
import { PageLoadError } from './PageLoadError.js';

const retryButton = () => screen.queryByRole('button', { name: 'נסו שוב' });
const home = () => screen.getByRole('link', { name: 'לדף הבית' });

describe('PageLoadError (docs/design/system-pages.md, round 2 and rules 3 and 4)', () => {
  it('shows the words of the error in a plain alert with a warning, and nothing else of it', () => {
    renderApp(<PageLoadError error={new NetworkError()} onRetry={() => undefined} />);

    expect(screen.getByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('offers "נסו שוב" for no connection, a service that is down and something unforeseen, and calls the retry', () => {
    for (const error of [
      new NetworkError(),
      new ApiError(503, 'SERVICE_UNAVAILABLE', 'down'),
      new ApiError(500, 'INTERNAL_ERROR', 'boom'),
    ]) {
      const onRetry = vi.fn();
      const { unmount } = renderApp(<PageLoadError error={error} onRetry={onRetry} />);

      fireEvent.click(retryButton() as HTMLElement);

      expect(onRetry).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it('moves the focus to the heading of the page when the retry is pressed, because the button leaves with the card', () => {
    renderApp(
      <main>
        <h1 tabIndex={-1}>רשימת האסטרטגיות</h1>
        <PageLoadError error={new NetworkError()} onRetry={() => undefined} />
      </main>,
    );
    const button = retryButton() as HTMLElement;
    button.focus();
    expect(button).toHaveFocus();

    fireEvent.click(button);

    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('never offers it for too many requests or a lock: a try that comes at once counts and lengthens the wait', () => {
    for (const error of [
      new ApiError(429, 'TOO_MANY_REQUESTS', 'slow down'),
      new ApiError(429, 'ACCOUNT_LOCKED', 'locked'),
    ]) {
      const { unmount } = renderApp(<PageLoadError error={error} onRetry={() => undefined} />);

      expect(retryButton()).toBeNull();
      unmount();
    }
  });

  it('offers none when the page gave no retry, whatever the error', () => {
    renderApp(<PageLoadError error={new NetworkError()} />);

    expect(retryButton()).toBeNull();
  });

  it('makes the retry the one orange button and the way home a plain link; without a retry the way home is the orange button', () => {
    const { unmount } = renderApp(
      <PageLoadError error={new NetworkError()} onRetry={() => undefined} />,
    );
    expect(retryButton()).toHaveClass('bg-cta');
    expect(home()).not.toHaveClass('bg-cta');
    unmount();

    renderApp(
      <PageLoadError error={new ApiError(429, 'ACCOUNT_LOCKED', 'x')} onRetry={() => undefined} />,
    );
    expect(home()).toHaveClass('bg-cta');
    expect(home()).toHaveAttribute('href', '/');
  });

  it('chooses the words by the code and never shows what the server said (iron rule S4)', () => {
    const { container } = renderApp(
      <PageLoadError
        error={new ApiError(500, 'INTERNAL_ERROR', 'MongoServerError at /srv/app/db.js:41')}
        onRetry={() => undefined}
      />,
    );

    expect(container).not.toHaveTextContent('Mongo');
    expect(container).not.toHaveTextContent('INTERNAL_ERROR');
    expect(container).not.toHaveTextContent('500');
  });

  it('always has Or, sad and sinking, over the card, with room above it for the head: the page that did not load never shows what the character must stay away from (decided 2026-11-22)', () => {
    const { container } = renderApp(<PageLoadError error={new NetworkError()} />);

    const or = container.querySelector('[data-or="peek"]') as HTMLElement;
    expect(or).toHaveAttribute('data-mood', 'sad');
    expect(or.closest('.relative')).toHaveClass('rounded-card');
    expect(or.closest('.mt-\\[168px\\]')).not.toBeNull();
    expect(container.querySelector('[data-reaction="droop"]')).not.toBeNull();
  });

  it('makes nothing orange when the page has an orange button of its own (`quiet`), and keeps the way home', () => {
    const { container, unmount } = renderApp(
      <PageLoadError error={new NetworkError()} onRetry={() => undefined} quiet />,
    );
    expect(retryButton()).not.toHaveClass('bg-cta');
    expect(container.querySelector('.bg-cta')).toBeNull();
    unmount();

    const locked = renderApp(
      <PageLoadError error={new ApiError(429, 'ACCOUNT_LOCKED', 'x')} quiet />,
    );
    expect(home()).not.toHaveClass('bg-cta');
    expect(home()).toHaveAttribute('href', '/');
    expect(locked.container.querySelector('.bg-cta')).toBeNull();
  });

  it('has no disabled control and no technical text', () => {
    const { container } = renderApp(
      <PageLoadError error={new NetworkError()} onRetry={() => undefined} />,
    );

    expect(container.querySelector('[disabled]')).toBeNull();
    expect(container.querySelector('pre, code')).toBeNull();
  });
});
