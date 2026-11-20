import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useKeepFocusAcrossSwitch } from './useKeepFocusAcrossSwitch.js';

/** The same record drawn two ways: a button on a wide screen, a link on a phone. */
const List = ({ wide }: { readonly wide: boolean }) => {
  const handlers = useKeepFocusAcrossSwitch(
    wide,
    (element) => element.closest<HTMLElement>('[id^="row-"]')?.id ?? null,
  );
  return (
    <div {...handlers}>
      {wide ? (
        <button type="button" id="row-a">
          wide a
        </button>
      ) : (
        <a href="#a" id="row-a">
          narrow a
        </a>
      )}
      <button type="button">elsewhere</button>
    </div>
  );
};

describe('useKeepFocusAcrossSwitch', () => {
  it('puts the focus on the same record in the new drawing', async () => {
    const view = render(<List wide={false} />);
    await userEvent.tab();
    expect(screen.getByRole('link', { name: 'narrow a' })).toHaveFocus();

    view.rerender(<List wide />);

    expect(screen.getByRole('button', { name: 'wide a' })).toHaveFocus();

    view.rerender(<List wide={false} />);
    expect(screen.getByRole('link', { name: 'narrow a' })).toHaveFocus();
  });

  it('leaves the focus alone when it was not in the list, or had moved on to something else', async () => {
    const view = render(<List wide={false} />);
    view.rerender(<List wide />);
    expect(document.body).toHaveFocus();

    view.rerender(<List wide={false} />);
    await userEvent.tab();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'elsewhere' })).toHaveFocus();

    view.rerender(<List wide />);
    expect(screen.getByRole('button', { name: 'elsewhere' })).toHaveFocus();
  });

  it('does not take the focus back for a person who clicked away', async () => {
    const view = render(<List wide={false} />);
    await userEvent.tab();
    act(() => screen.getByRole('link', { name: 'narrow a' }).blur());
    expect(document.body).toHaveFocus();

    view.rerender(<List wide />);

    expect(document.body).toHaveFocus();
  });
});
