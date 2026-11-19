import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import { expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { DataExportPage } from './DataExportPage.js';

const TOKEN = 'a'.repeat(43);
const FILE_TEXT = '{\n  "account": { "email": "dana@example.com" }\n}';

const LocationProbe = () => {
  const location = useLocation();
  // Not <output>: its implicit "status" role would collide with the page's own alerts.
  return <span data-testid="location">{location.pathname + location.search}</span>;
};

const renderPage = (
  route = `/account/export?token=${TOKEN}`,
  configure: (client: ReturnType<typeof createFakeAuthClient>) => void = () => {},
) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
  client.downloadDataExport.mockResolvedValue(FILE_TEXT);
  configure(client);
  renderApp(
    <StrictMode>
      <Routes>
        <Route path="/account/export" element={<DataExportPage />} />
      </Routes>
      <LocationProbe />
    </StrictMode>,
    { route, client },
  );
  return client;
};

const heading = () => screen.findByRole('heading', { level: 1, name: 'הורדת המידע שלי' });
const downloadButton = () => screen.findByRole('button', { name: 'הורדת הקובץ' });

/** jsdom has no object URLs and does not follow a click on a download link: both are stood in for. */
let createObjectURL: ReturnType<typeof vi.fn>;
let revokeObjectURL: ReturnType<typeof vi.fn>;
let clicked: HTMLAnchorElement[];

beforeEach(() => {
  createObjectURL = vi.fn(() => 'blob:test');
  revokeObjectURL = vi.fn();
  Object.defineProperty(URL, 'createObjectURL', {
    value: createObjectURL,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: revokeObjectURL,
    configurable: true,
    writable: true,
  });
  clicked = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked.push(this);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DataExportPage', () => {
  it('asks nothing of the server until the button is pressed - even when the page renders twice', async () => {
    const client = renderPage();
    await heading();
    await downloadButton();

    expect(client.downloadDataExport).not.toHaveBeenCalled();
    expect(screen.getByText(/הקישור פועל פעם אחת/)).toBeInTheDocument();
  });

  it('takes the token out of the address bar', async () => {
    renderPage();
    await heading();

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/account\/export$/),
    );
  });

  it('redeems the link once, and hands the text to the browser as a dated JSON file', async () => {
    const client = renderPage();
    await userEvent.click(await downloadButton());

    expect(await screen.findByText(/אם לא רואים אותו/)).toBeInTheDocument();
    expect(client.downloadDataExport).toHaveBeenCalledExactlyOnceWith(TOKEN);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0]![0] as Blob;
    expect(blob.type).toBe('application/json');
    expect(blob.size).toBe(FILE_TEXT.length);
    expect(clicked).toHaveLength(1);
    expect(clicked[0]!.download).toMatch(/^my-data-\d{4}-\d{2}-\d{2}\.json$/);
    expect(clicked[0]!.href).toBe('blob:test');
    expect(screen.getByRole('link', { name: 'לחשבון שלי' })).toHaveAttribute(
      'href',
      '/account?tab=data',
    );
    // The button has done its work: nothing offers the same link again.
    expect(screen.queryByRole('button', { name: 'הורדת הקובץ' })).not.toBeInTheDocument();
  });

  it('lets go of the object URL a moment after the click', async () => {
    renderPage();
    await userEvent.click(await downloadButton());
    await screen.findByText(/אם לא רואים אותו/);

    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:test'), {
      timeout: 3000,
    });
  });

  it('asks once however many times the button is pressed while the file is being made', async () => {
    let finish: (() => void) | undefined;
    const client = renderPage(undefined, (c) =>
      c.downloadDataExport.mockReturnValue(
        new Promise((resolve) => {
          finish = () => resolve(FILE_TEXT);
        }),
      ),
    );

    const button = await downloadButton();
    await userEvent.click(button);
    await userEvent.click(button);
    expectUnavailable(button);
    expect(client.downloadDataExport).toHaveBeenCalledTimes(1);

    finish?.();
    expect(await screen.findByText(/אם לא רואים אותו/)).toBeInTheDocument();
  });

  it('moves the focus to the page when the outcome replaces the button', async () => {
    renderPage();
    await userEvent.click(await downloadButton());
    await screen.findByRole('link', { name: 'לחשבון שלי' });

    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('says a link that is dead, without saying why, and does not offer to try again', async () => {
    const client = renderPage(undefined, (c) =>
      c.downloadDataExport.mockRejectedValue(
        new ApiError(400, 'INVALID_DATA_EXPORT_TOKEN', 'invalid'),
      ),
    );
    await userEvent.click(await downloadButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('הקישור אינו תקין');
    expect(screen.queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'לחשבון שלי' })).toBeInTheDocument();
    expect(client.downloadDataExport).toHaveBeenCalledTimes(1);
    expect(clicked).toHaveLength(0);
  });

  it('offers another try when the answer says nothing about the link', async () => {
    const client = renderPage(undefined, (c) =>
      c.downloadDataExport.mockRejectedValueOnce(new NetworkError()),
    );
    await userEvent.click(await downloadButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
    await userEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));

    expect(await screen.findByText(/אם לא רואים אותו/)).toBeInTheDocument();
    expect(client.downloadDataExport).toHaveBeenCalledTimes(2);
    expect(clicked).toHaveLength(1);
  });

  it('saves again from memory when only the saving failed - the link is spent and must not be asked for twice', async () => {
    const client = renderPage();
    createObjectURL.mockImplementationOnce(() => {
      throw new Error('quota');
    });
    await userEvent.click(await downloadButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'הקובץ נוצר, אבל הדפדפן לא הצליח לשמור אותו',
    );
    expect(clicked).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));

    expect(await screen.findByText(/אם לא רואים אותו/)).toBeInTheDocument();
    expect(clicked).toHaveLength(1);
    // One redemption, two attempts to save.
    expect(client.downloadDataExport).toHaveBeenCalledTimes(1);
  });

  it('offers another try after "too many requests", which is not about the link', async () => {
    renderPage(undefined, (c) =>
      c.downloadDataExport.mockRejectedValueOnce(new ApiError(429, 'TOO_MANY_REQUESTS', 'slow')),
    );
    await userEvent.click(await downloadButton());

    expect(await screen.findByRole('button', { name: 'נסו שוב' })).toBeInTheDocument();
  });

  it('says the link is missing when the address has no token, and asks nothing', async () => {
    const client = renderPage('/account/export');
    await heading();

    expect(await screen.findByRole('alert')).toHaveTextContent('הקישור חסר או שגוי');
    expect(screen.queryByRole('button', { name: 'הורדת הקובץ' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'לחשבון שלי' })).toBeInTheDocument();
    expect(client.downloadDataExport).not.toHaveBeenCalled();
  });
});

/** What a page may carry, as the design has it (docs/design/account.md, round 4): the character, and the buttons that are filled. */
const orOf = () => document.querySelector<HTMLElement>('[data-or="peek"]');
const filledOnes = () =>
  [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((element) =>
    /\bbg-(cta|danger)\b/.test(element.className),
  );

describe('DataExportPage - the new look (docs/design/account.md, round 4)', () => {
  it('has no character, says "the link works once" in a note of its own, and has the orange download button alone', async () => {
    renderPage();
    await heading();

    expect(orOf()).toBeNull();
    const button = await downloadButton();
    expect(filledOnes()).toEqual([button]);
    expect(
      screen.getByText('הקישור פועל פעם אחת: הקובץ נוצר ברגע שתלחצו, ולא נשמר אצלנו.'),
    ).toBeInTheDocument();
  });

  it('where a retry can work, "נסו שוב" is the orange button and the way back a text link', async () => {
    renderPage(undefined, (c) => c.downloadDataExport.mockRejectedValue(new NetworkError()));
    await userEvent.click(await downloadButton());

    const retry = await screen.findByRole('button', { name: 'נסו שוב' });
    expect(filledOnes()).toEqual([retry]);
    const back = screen.getByRole('link', { name: 'לחשבון שלי' });
    expect(back).toHaveAttribute('href', '/account?tab=data');
    expect(back.className).not.toContain('bg-cta');
  });
});
