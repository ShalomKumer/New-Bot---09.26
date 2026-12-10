import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/http.js';
import { expectFieldLocked, expectUnavailable } from '../../test/availability.js';
import { renderApp } from '../../test/render.js';
import { ReplaceKeyForm } from './ReplaceKeyForm.js';

const renderForm = () => {
  const onReplace = vi.fn<(input: { apiKey: string; apiSecret: string }) => Promise<void>>();
  const onCancel = vi.fn<() => void>();
  onReplace.mockResolvedValue(undefined);
  renderApp(
    <Routes>
      <Route
        path="/"
        element={
          <ReplaceKeyForm accountLabel="חשבון בוט BTC" onReplace={onReplace} onCancel={onCancel} />
        }
      />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
  );
  return { onReplace, onCancel };
};

const fill = async () => {
  await userEvent.type(screen.getByLabelText('מפתח API חדש'), 'a-brand-new-key');
  await userEvent.type(screen.getByLabelText('סוד API חדש'), 'a-brand-new-secret');
};

const submit = () => userEvent.click(screen.getByRole('button', { name: 'החלפת מפתח' }));

describe('ReplaceKeyForm', () => {
  it('names the sub-account it is for, and says up front that the old key stays valid at the exchange', () => {
    renderForm();

    expect(
      screen.getByRole('form', { name: /החלפת מפתח לתת-החשבון "חשבון בוט BTC"/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/המפתח הישן יישאר תקף בבורסה עד שתמחקו אותו שם/)).toBeInTheDocument();
    expect(screen.getByText(/ללא הרשאת משיכה/)).toBeInTheDocument();
  });

  it('reads the rules for the key with the field that has focus: same sub-account, no withdrawal, old key stays valid', () => {
    renderForm();

    const description = screen.getByLabelText('מפתח API חדש');
    expect(description).toHaveAccessibleDescription(/אותו תת-חשבון, ללא הרשאת משיכה/);
    expect(description).toHaveAccessibleDescription(/המפתח הישן יישאר תקף בבורסה/);
  });

  // A browser must not put the saved login of this site into an exchange key: the secret says it is a new password.
  it('keeps the browser and the password managers from filling the saved e-mail and password into the key and the secret', () => {
    renderForm();

    const key = screen.getByLabelText('מפתח API חדש');
    const secret = screen.getByLabelText('סוד API חדש');
    expect(key).toHaveAttribute('autocomplete', 'off');
    expect(secret).toHaveAttribute('autocomplete', 'new-password');
    for (const field of [key, secret]) {
      expect(field).toHaveAttribute('data-1p-ignore');
      expect(field).toHaveAttribute('data-lpignore', 'true');
    }
  });

  it('puts focus on the key field, and keeps the secret masked', () => {
    renderForm();

    expect(screen.getByLabelText('מפתח API חדש')).toHaveFocus();
    expect(screen.getByLabelText('סוד API חדש')).toHaveAttribute('type', 'password');
  });

  it('asks for nothing but the key and the secret', () => {
    renderForm();

    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.queryByLabelText(/שם|מזהה|בורסה/)).not.toBeInTheDocument();
  });

  it('sends exactly what was typed', async () => {
    const { onReplace } = renderForm();

    await fill();
    await submit();

    expect(onReplace).toHaveBeenCalledTimes(1);
    expect(onReplace).toHaveBeenCalledWith({
      apiKey: 'a-brand-new-key',
      apiSecret: 'a-brand-new-secret',
    });
  });

  it('does not call the API for an empty form, and names every missing field', async () => {
    const { onReplace } = renderForm();

    await submit();

    // The error comes first, then the rules for the key that the field always carries.
    expect(screen.getByLabelText('מפתח API חדש')).toHaveAccessibleDescription(
      /^נא להזין מפתח API הזינו מפתח חדש/,
    );
    expect(screen.getByLabelText('סוד API חדש')).toHaveAccessibleDescription('נא להזין סוד API');
    expect(onReplace).not.toHaveBeenCalled();
  });

  it('counts a key without its surrounding spaces, as the API does', async () => {
    const { onReplace } = renderForm();

    // Ten characters, but only blanks: nothing the exchange could have issued.
    await userEvent.type(screen.getByLabelText('מפתח API חדש'), '          ');
    await userEvent.type(screen.getByLabelText('סוד API חדש'), 'a-brand-new-secret');
    await submit();

    expect(screen.getByText('נא להזין מפתח API')).toBeInTheDocument();
    expect(onReplace).not.toHaveBeenCalled();
  });

  it('clears a field error as soon as that field is edited', async () => {
    renderForm();
    await submit();

    await userEvent.type(screen.getByLabelText('מפתח API חדש'), 'a');

    expect(screen.getByLabelText('מפתח API חדש')).not.toHaveAccessibleDescription(
      /נא להזין מפתח API/,
    );
    expect(screen.getByLabelText('סוד API חדש')).toHaveAccessibleDescription('נא להזין סוד API');
  });

  it.each([
    [422, 'EXCHANGE_ACCOUNT_MISMATCH', 'שייך לתת-חשבון אחר'],
    [422, 'WITHDRAWAL_PERMISSION_DETECTED', 'מאפשר משיכת כספים'],
    [422, 'EXCHANGE_KEY_REJECTED', 'הבורסה דחתה את המפתח'],
    [503, 'SERVICE_UNAVAILABLE', 'השירות אינו זמין כרגע'],
    [404, 'NOT_FOUND', 'הפריט לא נמצא'],
  ])(
    'shows a friendly message for %i %s, and keeps what was typed',
    async (status, code, message) => {
      const { onReplace } = renderForm();
      onReplace.mockRejectedValue(new ApiError(status, code, 'x'));

      await fill();
      await submit();

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(screen.getByLabelText('מפתח API חדש')).toHaveValue('a-brand-new-key');
      expect(screen.getByLabelText('סוד API חדש')).toHaveValue('a-brand-new-secret');
    },
  );

  it('can be submitted again after a failure', async () => {
    const { onReplace } = renderForm();
    onReplace
      .mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE', 'x'))
      .mockResolvedValueOnce(undefined);

    await fill();
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('השירות אינו זמין כרגע');
    await submit();

    await waitFor(() => expect(onReplace).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('maps a VALIDATION_ERROR field back onto the matching input', async () => {
    const { onReplace } = renderForm();
    onReplace.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'x', [{ path: 'apiSecret', message: 'too short' }]),
    );

    await fill();
    await submit();

    expect(await screen.findByLabelText('סוד API חדש')).toHaveAccessibleDescription(
      'סוד ה-API אינו תקין',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('redirects to /verify-email when the API reports an unverified email', async () => {
    const { onReplace } = renderForm();
    onReplace.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));

    await fill();
    await submit();

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });

  it('holds the fields and the buttons while the key is being checked', async () => {
    const { onReplace, onCancel } = renderForm();
    onReplace.mockReturnValue(new Promise(() => undefined));

    await fill();
    await submit();

    expectFieldLocked(screen.getByLabelText('מפתח API חדש'));
    expectFieldLocked(screen.getByLabelText('סוד API חדש'));
    expectUnavailable(screen.getByRole('button', { name: 'החלפת מפתח' }));
    expectUnavailable(screen.getByRole('button', { name: 'ביטול' }));
    // Escape must not walk away from a request that is already on its way.
    await userEvent.keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();
    expect(onReplace).toHaveBeenCalledTimes(1);
  });

  it('does not send the key again when Enter is pressed in a field while it is being checked', async () => {
    const { onReplace } = renderForm();
    onReplace.mockReturnValue(new Promise(() => undefined));

    await fill();
    await submit();
    await userEvent.type(screen.getByLabelText('סוד API חדש'), '{Enter}{Enter}');

    expect(onReplace).toHaveBeenCalledTimes(1);
  });

  it('moves focus to the secret when it is the only thing missing', async () => {
    const { onReplace } = renderForm();

    await userEvent.type(screen.getByLabelText('מפתח API חדש'), 'a-brand-new-key');
    await submit();

    expect(screen.getByLabelText('סוד API חדש')).toHaveFocus();
    expect(onReplace).not.toHaveBeenCalled();
  });

  it('does not leave an earlier refusal on screen when the next attempt is refused on the page', async () => {
    const { onReplace } = renderForm();
    onReplace.mockRejectedValueOnce(new ApiError(422, 'EXCHANGE_KEY_REJECTED', 'x'));

    await fill();
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('הבורסה דחתה את המפתח');

    await userEvent.clear(screen.getByLabelText('סוד API חדש'));
    await submit();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('סוד API חדש')).toHaveFocus();
  });

  it('cancels on the cancel button and on Escape, without sending anything', async () => {
    const { onReplace, onCancel } = renderForm();

    await userEvent.type(screen.getByLabelText('מפתח API חדש'), 'a-brand-new-key');
    await userEvent.click(screen.getByRole('button', { name: 'ביטול' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    await userEvent.type(screen.getByLabelText('סוד API חדש'), 'x');
    await userEvent.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onReplace).not.toHaveBeenCalled();
  });

  it('submits on Enter', async () => {
    const { onReplace } = renderForm();

    await userEvent.type(screen.getByLabelText('מפתח API חדש'), 'a-brand-new-key');
    await userEvent.type(screen.getByLabelText('סוד API חדש'), 'a-brand-new-secret{Enter}');

    expect(onReplace).toHaveBeenCalledTimes(1);
  });
});
