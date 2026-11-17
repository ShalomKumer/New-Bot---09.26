import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '../../api/http.js';
import { SectionLoadError } from './SectionLoadError.js';

describe('SectionLoadError (docs/design/system-pages.md, rule 6)', () => {
  it('is the plain alert with the words of the error and a text "נסו שוב" under it, and no character', () => {
    const onRetry = vi.fn();
    const { container } = render(<SectionLoadError error={new NetworkError()} onRetry={onRetry} />);

    expect(screen.getByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    fireEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-or]')).toBeNull();
    expect(screen.getByRole('button', { name: 'נסו שוב' })).not.toHaveClass('bg-cta');
  });

  it('has no retry on too many requests or on a lock, and none when the part gave no retry', () => {
    const { rerender } = render(
      <SectionLoadError
        error={new ApiError(429, 'TOO_MANY_REQUESTS', 'x')}
        onRetry={() => undefined}
      />,
    );
    expect(screen.queryByRole('button')).toBeNull();

    rerender(
      <SectionLoadError
        error={new ApiError(429, 'ACCOUNT_LOCKED', 'x')}
        onRetry={() => undefined}
      />,
    );
    expect(screen.queryByRole('button')).toBeNull();

    rerender(<SectionLoadError error={new NetworkError()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('never shows the text of the server, and never disables its button', () => {
    const { container } = render(
      <SectionLoadError
        error={new ApiError(500, 'INTERNAL_ERROR', 'stack trace at /srv/app')}
        onRetry={() => undefined}
      />,
    );

    expect(container).not.toHaveTextContent('stack trace');
    expect(container.querySelector('[disabled]')).toBeNull();
  });
});
