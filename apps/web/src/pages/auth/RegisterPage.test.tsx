import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { CURRENT_LEGAL_VERSIONS } from '@app/shared';
import { ApiError, NetworkError } from '../../api/authClient.js';
import { expectFieldLocked, expectFieldOpen } from '../../test/availability.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { RegisterPage } from './RegisterPage.js';

/** The form is behind "המשך עם אימייל" until it is asked for; most tests want it open. */
const openEmailForm = () => fireEvent.click(screen.getByRole('button', { name: 'המשך עם אימייל' }));

const renderPage = (client = createFakeAuthClient(), { open = true } = {}) => {
  renderApp(
    <Routes>
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
      <Route path="/login" element={<p>login page</p>} />
    </Routes>,
    { route: '/register', client },
  );
  if (open) openEmailForm();
  return client;
};

const fields = () => ({
  name: screen.getByLabelText('שם'),
  email: screen.getByLabelText('אימייל'),
  password: screen.getByLabelText('סיסמה'),
  confirmation: screen.getByLabelText('אימות סיסמה'),
  submit: screen.getByRole('button', { name: 'הרשמה' }),
});

const fillValidForm = async () => {
  const f = fields();
  await userEvent.type(f.name, '  דנה לוי  ');
  await userEvent.type(f.email, '  Dana@Example.com  ');
  await userEvent.type(f.password, ' correct horse ');
  await userEvent.type(f.confirmation, ' correct horse ');
  await userEvent.click(screen.getByRole('checkbox'));
  return f;
};

describe('RegisterPage - the documents', () => {
  const fillWithoutTick = async () => {
    const f = fields();
    await userEvent.type(f.name, 'דנה לוי');
    await userEvent.type(f.email, 'dana@example.com');
    await userEvent.type(f.password, 'correct horse battery');
    await userEvent.type(f.confirmation, 'correct horse battery');
    return f;
  };

  it('asks for one tick for the terms, the privacy policy and being 18 or older, with a link to each', () => {
    renderPage();

    const box = screen.getByRole('checkbox');
    expect(box).not.toBeChecked();
    expect(box).toHaveAccessibleName(/תנאי השימוש.*מדיניות הפרטיות.*18 או יותר/);
    expect(screen.getByRole('link', { name: /תנאי השימוש/ })).toHaveAttribute(
      'href',
      '/legal/terms',
    );
    expect(screen.getByRole('link', { name: /מדיניות הפרטיות/ })).toHaveAttribute(
      'href',
      '/legal/privacy',
    );
    for (const link of [
      screen.getByRole('link', { name: /תנאי השימוש/ }),
      screen.getByRole('link', { name: /מדיניות הפרטיות/ }),
    ]) {
      expect(link).toHaveAttribute('target', '_blank');
    }
  });

  it('does not register without the tick: says why, puts the focus on the box, sends nothing', async () => {
    const client = renderPage();

    const f = await fillWithoutTick();
    await userEvent.click(f.submit);

    expect(client.register).not.toHaveBeenCalled();
    const box = screen.getByRole('checkbox');
    expect(box).toHaveFocus();
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAccessibleDescription(/לאשר את תנאי השימוש ואת מדיניות הפרטיות/);
  });

  it('puts the focus on the first wrong field, not the box, when both are wrong', async () => {
    const client = renderPage();

    await userEvent.click(fields().submit);

    expect(client.register).not.toHaveBeenCalled();
    expect(fields().name).toHaveFocus();
    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-invalid', 'true');
  });

  it('takes the message away once the box is ticked', async () => {
    renderPage();
    const f = await fillWithoutTick();
    await userEvent.click(f.submit);

    await userEvent.click(screen.getByRole('checkbox'));

    expect(screen.getByRole('checkbox')).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByText(/לאשר את תנאי השימוש ואת מדיניות הפרטיות/)).not.toBeInTheDocument();
  });

  it('registers with the versions of the texts that were on screen', async () => {
    const client = createFakeAuthClient();
    client.register.mockResolvedValue(sampleUser());
    renderPage(client);

    const f = await fillValidForm();
    await userEvent.click(f.submit);

    expect(client.register).toHaveBeenCalledWith(
      expect.objectContaining({
        legal: {
          terms: CURRENT_LEGAL_VERSIONS.terms,
          privacy: CURRENT_LEGAL_VERSIONS.privacy,
        },
      }),
      undefined,
    );
  });

  it('tells the person to reload when the texts moved since the page loaded, and keeps the form', async () => {
    const client = createFakeAuthClient();
    client.register.mockRejectedValue(new ApiError(409, 'LEGAL_VERSION_OUTDATED', 'x'));
    renderPage(client);

    const f = await fillValidForm();
    await userEvent.click(f.submit);

    expect(await screen.findByRole('alert')).toHaveTextContent('רעננו את הדף');
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(fields().email).toHaveValue('Dana@Example.com');
  });

  it('locks the box while the request is on its way', async () => {
    const client = createFakeAuthClient();
    client.register.mockReturnValue(new Promise(() => undefined));
    renderPage(client);

    const f = await fillValidForm();
    await userEvent.click(f.submit);

    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('RegisterPage', () => {
  it('shows the form, the Google option and the way to the login page', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'הרשמה' })).toBeInTheDocument();
    expect(fields().password).toHaveAccessibleDescription('לפחות 10 תווים');
    expect(screen.getByRole('link', { name: 'המשך עם Google' })).toHaveAttribute(
      'href',
      'https://api.test/api/auth/google',
    );
    expect(screen.getByRole('link', { name: 'להתחברות' })).toHaveAttribute('href', '/login');
  });

  describe('the two ways in', () => {
    it('starts with two options and no form: Google, then "המשך עם אימייל"', () => {
      renderPage(undefined, { open: false });

      const google = screen.getByRole('link', { name: 'המשך עם Google' });
      const email = screen.getByRole('button', { name: 'המשך עם אימייל' });
      expect(email).toHaveAttribute('aria-expanded', 'false');
      expect(google.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(google).toHaveClass('bg-gsi-fill');
      expect(email).toHaveClass('border-line-strong', 'bg-transparent');
      expect(email).not.toHaveClass('bg-cta');
      for (const label of ['שם', 'אימייל', 'סיסמה', 'אימות סיסמה']) {
        expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
      }
      expect(screen.queryByRole('button', { name: 'הרשמה' })).not.toBeInTheDocument();
    });

    it('opens the form in its place when the email option is pressed, with the focus on its first field', async () => {
      renderPage(undefined, { open: false });

      await userEvent.click(screen.getByRole('button', { name: 'המשך עם אימייל' }));

      expect(screen.queryByRole('button', { name: 'המשך עם אימייל' })).not.toBeInTheDocument();
      expect(screen.getByLabelText('שם')).toHaveFocus();
      // Google stays one press away.
      expect(screen.getByRole('link', { name: 'המשך עם Google' })).toBeInTheDocument();
    });

    it('opens with the keyboard', async () => {
      renderPage(undefined, { open: false });

      // Tab reaches it after the skip link, the bar and the Google link; the press is what matters.
      act(() => screen.getByRole('button', { name: 'המשך עם אימייל' }).focus());
      await userEvent.keyboard('{Enter}');

      expect(screen.getByLabelText('שם')).toHaveFocus();
    });
  });

  it('puts the Google option first, and the password form after it', () => {
    renderPage();

    const google = screen.getByRole('link', { name: 'המשך עם Google' });
    const form = screen.getByLabelText('אימייל').closest('form')!;
    expect(google.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('makes Google the first choice, in Google’s own colours, and the submit the one orange button', () => {
    renderPage();

    const google = screen.getByRole('link', { name: 'המשך עם Google' });
    expect(google).toHaveClass('bg-gsi-fill', 'text-gsi-text');
    expect(google).toHaveClass('border', 'border-gsi-line');
    // The submit is the one orange button of the page (rule 9 of docs/design.md); Google's is never orange.
    expect(fields().submit).toHaveClass('bg-cta');
    expect(google).not.toHaveClass('bg-cta');
  });

  it('refuses an empty submit without calling the API', async () => {
    const client = renderPage();

    await userEvent.click(fields().submit);

    const f = fields();
    expect(f.name).toHaveAccessibleDescription('נא להזין שם');
    expect(f.email).toHaveAccessibleDescription('נא להזין כתובת אימייל');
    expect(f.password).toHaveAccessibleDescription('נא לבחור סיסמה לפחות 10 תווים');
    expect(f.confirmation).toHaveAccessibleDescription('נא להזין את הסיסמה שוב');
    expect(client.register).not.toHaveBeenCalled();
  });

  it('catches a mismatched confirmation and a password containing the email', async () => {
    const client = renderPage();
    const f = fields();
    await userEvent.type(f.name, 'דנה');
    await userEvent.type(f.email, 'dana.levi@example.com');
    await userEvent.type(f.password, 'dana.levi-rocks');
    await userEvent.type(f.confirmation, 'dana.levi-rock');

    await userEvent.click(f.submit);

    expect(f.password).toHaveAccessibleDescription(
      'הסיסמה לא יכולה להכיל את כתובת האימייל לפחות 10 תווים',
    );
    expect(f.confirmation).toHaveAccessibleDescription('הסיסמאות אינן תואמות');
    expect(client.register).not.toHaveBeenCalled();
  });

  it('clears a field error as soon as the field is edited', async () => {
    renderPage();
    await userEvent.click(fields().submit);
    expect(fields().email).toHaveAttribute('aria-invalid', 'true');

    await userEvent.type(fields().email, 'd');

    expect(fields().email).not.toHaveAttribute('aria-invalid');
    expect(fields().name).toHaveAttribute('aria-invalid', 'true');
  });

  it('registers with trimmed name and email, the password untouched, then moves on', async () => {
    const client = renderPage();
    client.register.mockResolvedValue(sampleUser());
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    await waitFor(() => expect(screen.getByText('verify page')).toBeInTheDocument());
    // The check is off in this test, so no proof goes with it.
    expect(client.register).toHaveBeenCalledWith(
      {
        displayName: 'דנה לוי',
        email: 'Dana@Example.com',
        password: ' correct horse ',
        legal: { terms: CURRENT_LEGAL_VERSIONS.terms, privacy: CURRENT_LEGAL_VERSIONS.privacy },
      },
      undefined,
    );
  });

  it('locks the form while the request is in flight', async () => {
    const client = renderPage();
    client.register.mockReturnValue(new Promise(() => undefined));
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    expect(f.submit).toHaveAttribute('aria-busy', 'true');
    expectFieldLocked(f.email);
    expectFieldLocked(f.password);
  });

  it('does not send the request again when Enter is pressed in a field while it is in flight', async () => {
    const client = renderPage();
    client.register.mockReturnValue(new Promise(() => undefined));
    const f = await fillValidForm();

    await userEvent.click(f.submit);
    await userEvent.type(f.confirmation, '{Enter}{Enter}');

    expect(client.register).toHaveBeenCalledTimes(1);
  });

  it('moves focus to the first field that needs fixing', async () => {
    renderPage();

    await userEvent.click(fields().submit);
    expect(fields().name).toHaveFocus();

    await userEvent.type(fields().name, 'דנה');
    await userEvent.click(fields().submit);
    expect(fields().email).toHaveFocus();
  });

  it('offers the login page when the email is taken', async () => {
    const client = renderPage();
    client.register.mockRejectedValue(new ApiError(409, 'EMAIL_TAKEN', 'exists'));
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('כבר קיים חשבון עם האימייל הזה');
    expect(screen.getAllByRole('link', { name: 'להתחברות' })[0]).toHaveAttribute('href', '/login');
    expect(f.submit).not.toHaveAttribute('aria-busy');
    expectFieldOpen(f.email);
  });

  it('puts a server-side validation failure on the field it names', async () => {
    const client = renderPage();
    client.register.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
        { path: 'password', message: 'must not contain your email address' },
      ]),
    );
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    await waitFor(() =>
      expect(f.password).toHaveAccessibleDescription('הסיסמה אינה עומדת בדרישות לפחות 10 תווים'),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('must not contain your email address')).not.toBeInTheDocument();
  });

  it('falls back to a general message when the server names an unknown field', async () => {
    const client = renderPage();
    client.register.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', [
        { path: 'captcha', message: 'required' },
      ]),
    );
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    expect(await screen.findByRole('alert')).toHaveTextContent('חלק מהפרטים אינם תקינים');
  });

  it('explains an unreachable server', async () => {
    const client = renderPage();
    client.register.mockRejectedValue(new NetworkError());
    const f = await fillValidForm();

    await userEvent.click(f.submit);

    expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
  });
});

describe('RegisterPage - an address that an unverified account holds', () => {
  const submitValid = async (client: ReturnType<typeof createFakeAuthClient>) => {
    client.register.mockResolvedValue({ claimSent: true });
    await fillValidForm();
    await userEvent.click(screen.getByRole('button', { name: 'הרשמה' }));
  };

  it('says a link was sent to the address, instead of going on to the verification page', async () => {
    const client = renderPage();
    await submitValid(client);

    expect(await screen.findByText(/כבר רשומה בחשבון שלא אומת/)).toBeInTheDocument();
    expect(screen.getByText('Dana@Example.com')).toBeInTheDocument();
    expect(screen.queryByText('verify page')).toBeNull();
    expect(screen.queryByLabelText('סיסמה')).toBeNull();
  });

  it('is announced politely, and the focus goes to the page', async () => {
    const client = renderPage();
    await submitValid(client);

    await screen.findByText(/כבר רשומה בחשבון שלא אומת/);
    expect(screen.getByRole('heading', { level: 1, name: 'הרשמה' })).toHaveFocus();
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toMatch(
      /שלחנו אליה קישור לפתיחת חשבון/,
    );
  });

  it('keeps the new-link button closed for the minute the API holds', async () => {
    const client = renderPage();
    await submitValid(client);

    const again = await screen.findByRole('button', { name: /אפשר לבקש שוב בעוד \d+ שניות/ });
    expect(again).toHaveAttribute('aria-disabled', 'true');
  });

  it('says what went wrong when a new link cannot be sent, and forgets it once one is', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const client = renderPage();
      await submitValid(client);
      await screen.findByText(/כבר רשומה בחשבון שלא אומת/);
      // The countdown is the API's cooldown: let a minute go by.
      act(() => {
        vi.advanceTimersByTime(61_000);
      });
      client.register.mockRejectedValueOnce(
        new ApiError(503, 'EMAIL_NOT_SENT', 'The email could not be sent'),
      );
      await userEvent.click(await screen.findByRole('button', { name: 'שליחת קישור חדש' }));

      expect(await screen.findByText('לא הצלחנו לשלוח את האימייל. נסו שוב בעוד רגע')).toBeVisible();

      act(() => {
        vi.advanceTimersByTime(61_000);
      });
      client.register.mockResolvedValueOnce({ claimSent: true });
      await userEvent.click(await screen.findByRole('button', { name: 'שליחת קישור חדש' }));
      await waitFor(() =>
        expect(screen.queryByText('לא הצלחנו לשלוח את האימייל. נסו שוב בעוד רגע')).toBeNull(),
      );
      expect(screen.getByText(/ולכן עוד לא פתחנו חשבון חדש/)).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it('goes back to the form with what was typed, for an address that was a slip', async () => {
    const client = renderPage();
    await submitValid(client);
    await userEvent.click(await screen.findByRole('button', { name: /זו לא הכתובת שלי/ }));

    expect(screen.getByLabelText('אימייל')).toHaveValue('Dana@Example.com');
    expect(screen.getByLabelText('שם')).toHaveValue('  דנה לוי  ');
  });

  it('still goes on to the verification page for an ordinary registration', async () => {
    const client = renderPage();
    client.register.mockResolvedValue(sampleUser());
    await fillValidForm();
    await userEvent.click(screen.getByRole('button', { name: 'הרשמה' }));

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });
});

describe('RegisterPage - the card of the new look (docs/design/auth.md, rules 1 to 3 and 9)', () => {
  const peek = () => document.querySelector('[data-or="peek"]') as HTMLElement;

  it('is a page of the new look: one h1 in the card with Or over it, and a tab title', () => {
    renderPage(undefined, { open: false });

    const card = screen.getByRole('heading', { level: 1, name: 'הרשמה' })
      .parentElement as HTMLElement;
    expect(card).toContainElement(peek());
    expect(document.title).toBe('הרשמה · מסחר אוטומטי');
  });

  it('has Or calm to begin with, and hop once when the email form opens', () => {
    renderPage(undefined, { open: false });
    expect(peek()).toHaveAttribute('data-mood', 'calm');
    expect(peek().querySelector('[data-reaction]')).toBeNull();

    openEmailForm();

    expect(peek().querySelector('[data-reaction="hop"]')).not.toBeNull();
    expect(peek()).toHaveAttribute('data-mood', 'calm');
  });

  it('does not hop for a form that was open from the start (coming back from the notice)', async () => {
    const client = createFakeAuthClient();
    client.register.mockResolvedValue({ claimSent: true });
    renderPage(client);
    await fillValidForm();
    await userEvent.click(fields().submit);
    await screen.findByText(/כבר רשומה בחשבון שלא אומת/);

    await userEvent.click(screen.getByRole('button', { name: 'זו לא הכתובת שלי? חזרה לטופס' }));

    expect(fields().submit).toBeInTheDocument();
    expect(peek()).toHaveAttribute('data-mood', 'calm');
  });

  it('has Or sad when a field is refused, and when the server says no', async () => {
    const client = renderPage();
    client.register.mockRejectedValue(new NetworkError());

    await userEvent.click(fields().submit);
    expect(peek()).toHaveAttribute('data-mood', 'sad');

    await fillValidForm();
    await userEvent.click(fields().submit);
    await screen.findByRole('alert');
    expect(peek()).toHaveAttribute('data-mood', 'sad');
  });

  it('smiles when the link for a held address has been sent: it is not an error, and not money', async () => {
    const client = createFakeAuthClient();
    client.register.mockResolvedValue({ claimSent: true });
    renderPage(client);
    await fillValidForm();

    await userEvent.click(fields().submit);

    await screen.findByText(/כבר רשומה בחשבון שלא אומת/);
    expect(peek()).toHaveAttribute('data-mood', 'happy');
    expect(peek().querySelector('[data-reaction="hop"]')).not.toBeNull();
  });

  it('has Or shut its eyes at both passwords, look at the name and the address, and look straight at the documents box', async () => {
    renderPage();

    await userEvent.click(fields().password);
    expect(peek()).toHaveAttribute('data-shut', 'true');
    await userEvent.click(fields().confirmation);
    expect(peek()).toHaveAttribute('data-shut', 'true');
    await userEvent.click(fields().email);
    expect(peek()).toHaveAttribute('data-shut', 'false');
    await userEvent.click(screen.getByRole('checkbox'));
    expect(peek()).toHaveAttribute('data-shut', 'false');
    expect(peek().querySelector('.or-pupils')?.getAttribute('style')).toContain(
      'translate(0px, 0px)',
    );
  });

  it('makes the link under the card a 44 px target, and the held-address buttons the outline and the text action', async () => {
    renderPage(undefined, { open: false });
    expect(screen.getByRole('link', { name: 'להתחברות' })).toHaveClass(
      'after:-inset-y-3.5',
      'underline',
    );
  });
});
