import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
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
  return f;
};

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
      expect(google).toHaveClass('bg-google');
      expect(email).toHaveClass('border', 'bg-transparent');
      expect(email).not.toHaveClass('bg-accent');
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

  it('makes Google the first choice, in its own light theme, with the password form as the second choice', () => {
    renderPage();

    const google = screen.getByRole('link', { name: 'המשך עם Google' });
    expect(google).toHaveClass('bg-google', 'text-on-google');
    expect(google).toHaveClass('border', 'border-google-line');
    const submit = fields().submit;
    expect(submit).toHaveClass('border', 'bg-transparent');
    expect(submit).not.toHaveClass('bg-accent');
  });

  it('refuses an empty submit without calling the API', async () => {
    const client = renderPage();

    await userEvent.click(fields().submit);

    const f = fields();
    expect(f.name).toHaveAccessibleDescription('נא להזין שם');
    expect(f.email).toHaveAccessibleDescription('נא להזין כתובת אימייל');
    expect(f.password).toHaveAccessibleDescription('נא לבחור סיסמה');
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

    expect(f.password).toHaveAccessibleDescription('הסיסמה לא יכולה להכיל את כתובת האימייל');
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
    expect(client.register).toHaveBeenCalledWith({
      displayName: 'דנה לוי',
      email: 'Dana@Example.com',
      password: ' correct horse ',
    });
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
      expect(f.password).toHaveAccessibleDescription('הסיסמה אינה עומדת בדרישות'),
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
