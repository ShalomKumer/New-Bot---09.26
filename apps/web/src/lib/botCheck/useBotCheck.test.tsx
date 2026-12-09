import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BotCheckUnreachableError } from '../../api/botCheckErrors.js';
import { BotCheckClientProvider } from '../../contexts/BotCheckClientContext.js';
import { ThemeProvider } from '../../contexts/ThemeContext.js';
import { BotCheckBox } from '../../dna/form/BotCheckBox.js';
import { createFakeBotCheckClient } from '../../test/fakeBotCheckClient.js';
import {
  installFakeTurnstile,
  removeFakeTurnstile,
  type FakeTurnstile,
} from '../../test/fakeTurnstile.js';
import { FLEXIBLE_MIN_WIDTH } from './turnstile.js';
import { PROOF_WAIT_MS, useBotCheck } from './useBotCheck.js';

const SITE_KEY = '0x4AAAAAAAexamplesitekey1';

/** A form with nothing in it but the check and one button that sends with a proof, and what the send saw. */
const Probe = ({ send }: { readonly send: (proof: string | undefined) => Promise<void> }) => {
  const control = useBotCheck('contact');
  const [outcome, setOutcome] = useState('none yet');
  return (
    <>
      <BotCheckBox control={control} />
      <button
        type="button"
        onClick={() =>
          void control
            .withProof(send)
            .then(() => setOutcome('sent'))
            .catch((error: unknown) =>
              setOutcome(error instanceof BotCheckUnreachableError ? 'unreachable' : 'rejected'),
            )
        }
      >
        send
      </button>
      <output>{outcome}</output>
    </>
  );
};

const renderProbe = (
  send: (proof: string | undefined) => Promise<void>,
  siteKey: string | null = SITE_KEY,
) => {
  const client = createFakeBotCheckClient(siteKey);
  const view = render(
    <ThemeProvider>
      <BotCheckClientProvider client={client}>
        <Probe send={send} />
      </BotCheckClientProvider>
    </ThemeProvider>,
  );
  return { client, ...view };
};

const sendButton = () => screen.getByRole('button', { name: 'send' });

describe('useBotCheck', () => {
  let widget: FakeTurnstile;

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    widget = installFakeTurnstile();
  });

  afterEach(() => {
    removeFakeTurnstile();
    vi.useRealTimers();
  });

  describe('with the check off (no key)', () => {
    it('sends at once with no proof, draws nothing, loads nothing and shows no notice', async () => {
      const send = vi.fn(() => Promise.resolve());
      const { client } = renderProbe(send, null);

      await userEvent.click(sendButton());

      await waitFor(() => expect(send).toHaveBeenCalledExactlyOnceWith(undefined));
      expect(client.siteKey).toHaveBeenCalledOnce();
      expect(widget.api.render).not.toHaveBeenCalled();
      expect(screen.queryByText(/Cloudflare/)).not.toBeInTheDocument();
    });
  });

  describe('with the check on', () => {
    it('draws the widget for its own form, in the site’s own theme, in Hebrew, and shows who checks and where the policy is', async () => {
      renderProbe(() => Promise.resolve());

      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
      expect(widget.options()).toMatchObject({
        sitekey: SITE_KEY,
        action: 'contact',
        theme: 'light',
        language: 'he',
        appearance: 'interaction-only',
      });
      expect(await screen.findByText(/Turnstile של Cloudflare/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'הפרטים במדיניות הפרטיות' })).toHaveAttribute(
        'href',
        '/legal/privacy',
      );
    });

    it('draws the flexible widget where it fits and the compact one in a place narrower than that', async () => {
      const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get');
      width.mockReturnValue(FLEXIBLE_MIN_WIDTH);
      const wide = renderProbe(() => Promise.resolve());
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
      expect(widget.options().size).toBe('flexible');
      wide.unmount();

      width.mockReturnValue(FLEXIBLE_MIN_WIDTH - 1);
      renderProbe(() => Promise.resolve());
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledTimes(2));
      expect(widget.options().size).toBe('compact');
      width.mockRestore();
    });

    it('draws it in the dark theme when the site is dark, never "auto"', async () => {
      window.localStorage.setItem('theme', 'dark');
      renderProbe(() => Promise.resolve());

      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
      expect(widget.options().theme).toBe('dark');
    });

    it('holds the send until the proof comes, then sends exactly that proof', async () => {
      const send = vi.fn(() => Promise.resolve());
      renderProbe(send);
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());

      await userEvent.click(sendButton());
      expect(send).not.toHaveBeenCalled();

      act(() => widget.solve('proof-1'));

      await waitFor(() => expect(send).toHaveBeenCalledExactlyOnceWith('proof-1'));
      expect(await screen.findByText('sent')).toBeInTheDocument();
    });

    it('sends at once when the proof is already in hand', async () => {
      const send = vi.fn(() => Promise.resolve());
      renderProbe(send);
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
      act(() => widget.solve('proof-1'));

      await userEvent.click(sendButton());

      await waitFor(() => expect(send).toHaveBeenCalledExactlyOnceWith('proof-1'));
    });

    it('asks for a new proof after a send, whatever the answer was - a proof is good once', async () => {
      const send = vi
        .fn<(proof: string | undefined) => Promise<void>>()
        .mockRejectedValueOnce(new Error('the server said no'))
        .mockResolvedValue(undefined);
      renderProbe(send);
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
      act(() => widget.solve('proof-1'));

      await userEvent.click(sendButton());
      expect(await screen.findByText('rejected')).toBeInTheDocument();
      expect(widget.api.reset).toHaveBeenCalledExactlyOnceWith('widget-1');

      // The spent proof is not offered again: the second send waits for a new one.
      await userEvent.click(sendButton());
      expect(send).toHaveBeenCalledTimes(1);
      act(() => widget.solve('proof-2'));
      await waitFor(() => expect(send).toHaveBeenLastCalledWith('proof-2'));
    });

    it('waits for a new proof when the one it held has expired', async () => {
      const send = vi.fn(() => Promise.resolve());
      renderProbe(send);
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
      act(() => widget.solve('old'));
      act(() => widget.expire());

      await userEvent.click(sendButton());
      expect(send).not.toHaveBeenCalled();
      act(() => widget.solve('fresh'));

      await waitFor(() => expect(send).toHaveBeenCalledExactlyOnceWith('fresh'));
    });

    it('tells the visitor, in words and in a status, when there is a box to tick - and stops when it is done', async () => {
      renderProbe(() => Promise.resolve());
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());

      act(() => widget.interactive(true));
      expect(await screen.findByText('כדי להמשיך, סמנו את תיבת האימות שמופיעה כאן')).toBeVisible();

      act(() => widget.solve('proof-1'));
      await waitFor(() =>
        expect(screen.queryByText('כדי להמשיך, סמנו את תיבת האימות שמופיעה כאן')).toBeNull(),
      );
    });

    it('removes the widget, with its page', async () => {
      const { unmount } = renderProbe(() => Promise.resolve());
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());

      unmount();

      expect(widget.api.remove).toHaveBeenCalledExactlyOnceWith('widget-1');
    });

    it('says the check could not run, and sends nothing, when Cloudflare gives up', async () => {
      const send = vi.fn(() => Promise.resolve());
      renderProbe(send);
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
      act(() => widget.fail());

      await userEvent.click(sendButton());

      expect(await screen.findByText('unreachable')).toBeInTheDocument();
      expect(send).not.toHaveBeenCalled();
    });

    it('says so, and sends nothing, when no proof comes in time', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const send = vi.fn(() => Promise.resolve());
      renderProbe(send);
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());

      await userEvent.click(sendButton());
      await act(() => vi.advanceTimersByTimeAsync(PROOF_WAIT_MS + 1));

      expect(await screen.findByText('unreachable')).toBeInTheDocument();
      expect(send).not.toHaveBeenCalled();
      // A widget that gave no answer at all is drawn again, so the next try starts from a new one.
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledTimes(2));
    });

    it('does not give up on a visitor who is still ticking the box, however long it takes', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const send = vi.fn(() => Promise.resolve());
      renderProbe(send);
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
      act(() => widget.interactive(true));

      await userEvent.click(sendButton());
      await act(() => vi.advanceTimersByTimeAsync(PROOF_WAIT_MS * 3));
      expect(screen.getByText('none yet')).toBeInTheDocument();

      act(() => widget.solve('late-proof'));

      await waitFor(() => expect(send).toHaveBeenCalledExactlyOnceWith('late-proof'));
      expect(await screen.findByText('sent')).toBeInTheDocument();
    });

    it('says the check could not run when the browser cannot run the widget', async () => {
      const send = vi.fn(() => Promise.resolve());
      renderProbe(send);
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());
      act(() => widget.unsupported());

      await userEvent.click(sendButton());

      expect(await screen.findByText('unreachable')).toBeInTheDocument();
      expect(send).not.toHaveBeenCalled();
    });

    it('says the check could not run, and does not crash the page, when drawing the widget throws', async () => {
      widget.api.render.mockImplementationOnce(() => {
        throw new Error('the widget could not be drawn');
      });
      const send = vi.fn(() => Promise.resolve());
      renderProbe(send);
      await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());

      await userEvent.click(sendButton());

      expect(await screen.findByText('unreachable')).toBeInTheDocument();
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe('when the script cannot be loaded (a blocker, a network that refuses the host)', () => {
    beforeEach(() => {
      // No fake on the window: the page's own loader adds the script, and the test says how it ended.
      removeFakeTurnstile();
    });

    const scriptTag = () =>
      document.head.querySelector<HTMLScriptElement>('script[src*="challenges.cloudflare.com"]');

    it('adds the script only once a form is on the screen, from Cloudflare and with explicit rendering', async () => {
      expect(scriptTag()).toBeNull();

      renderProbe(() => Promise.resolve());

      await waitFor(() => expect(scriptTag()).not.toBeNull());
      expect(scriptTag()?.src).toBe(
        'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
      );
    });

    it('does not add it at all when the check is off', async () => {
      const { client } = renderProbe(() => Promise.resolve(), null);

      await waitFor(() => expect(client.siteKey).toHaveBeenCalled());
      expect(scriptTag()).toBeNull();
    });

    it('says the check could not run, sends nothing, and tries the script again on the next press', async () => {
      const send = vi.fn(() => Promise.resolve());
      renderProbe(send);
      await waitFor(() => expect(scriptTag()).not.toBeNull());
      act(() => {
        scriptTag()?.dispatchEvent(new Event('error'));
      });

      await userEvent.click(sendButton());
      expect(await screen.findByText('unreachable')).toBeInTheDocument();
      expect(send).not.toHaveBeenCalled();

      // The press asked for another try: the script is added again, and this time it is there.
      await waitFor(() => expect(scriptTag()).not.toBeNull());
      const retry = installFakeTurnstile();
      act(() => {
        scriptTag()?.dispatchEvent(new Event('load'));
      });
      await waitFor(() => expect(retry.api.render).toHaveBeenCalledOnce());
      act(() => retry.solve('proof-after-retry'));

      await userEvent.click(sendButton());
      await waitFor(() => expect(send).toHaveBeenCalledExactlyOnceWith('proof-after-retry'));
    });
  });

  it('leaves the status line empty while nothing is asked of the visitor', async () => {
    renderProbe(() => Promise.resolve());
    await waitFor(() => expect(widget.api.render).toHaveBeenCalledOnce());

    expect(document.querySelector('p[role="status"]')).toBeEmptyDOMElement();
  });
});
