import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { CURRENT_LEGAL_VERSIONS } from '@app/shared';
import { ApiError } from '../../api/http.js';
import { createFakeBotsClient, sampleConnection } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { StartBotForm } from './StartBotForm.js';

const BotsProbe = () => {
  const { state } = useLocation();
  return <p data-state={JSON.stringify(state)}>my bots page</p>;
};

// The two hints under the names of the key form, said once here so a changed word is changed in one place.
const NAME_HINT = 'כך הוא יופיע ברשימת הבוטים שלכם.';
const NOTE_HINT =
  'הערה לעצמכם, למשל השם שנתתם לתת-החשבון בבורסה. האתר מזהה את התת-חשבון לפי המפתח ולא לפי מה שכתוב כאן.';

const renderForm = (
  mode: 'auto' | 'manual' = 'manual',
  network: 'testnet' | 'mainnet' = 'testnet',
) => {
  const client = createFakeBotsClient();
  renderApp(
    <Routes>
      <Route
        path="/"
        element={<StartBotForm botId="bot-1" exchange="binance" mode={mode} network={network} />}
      />
      <Route path="/bots" element={<BotsProbe />} />
      <Route path="/verify-email" element={<p>verify page</p>} />
    </Routes>,
    { botsClient: client },
  );
  return client;
};

const fill = async () => {
  await userEvent.type(screen.getByLabelText('שם התת-חשבון'), 'חשבון בוט BTC');
  await userEvent.type(screen.getByLabelText('השם של התת-חשבון בבורסה'), 'sub-1');
  await userEvent.type(screen.getByLabelText('מפתח API'), 'a-valid-looking-key');
  await userEvent.type(screen.getByLabelText('סוד API'), 'a-valid-looking-secret');
  await userEvent.click(screen.getByRole('checkbox'));
};

const submit = () => userEvent.click(screen.getByRole('button', { name: 'חיבור והתחלת מסחר' }));

describe('StartBotForm', () => {
  it('moves focus to the first field that needs fixing', async () => {
    const client = renderForm();

    await submit();
    expect(screen.getByLabelText('שם התת-חשבון')).toHaveFocus();

    await userEvent.type(screen.getByLabelText('שם התת-חשבון'), 'חשבון בוט BTC');
    await submit();
    expect(screen.getByLabelText('השם של התת-חשבון בבורסה')).toHaveFocus();
    expect(client.createConnection).not.toHaveBeenCalled();
  });

  it('does not start the bot twice when Enter is pressed in a field while the first is in flight', async () => {
    const client = renderForm();
    client.createConnection.mockReturnValue(new Promise(() => undefined));

    await fill();
    await submit();
    await userEvent.type(screen.getByLabelText('סוד API'), '{Enter}{Enter}');

    expect(client.createConnection).toHaveBeenCalledTimes(1);
  });

  it('starts the bot on the exchange it was given, in one request, with no picker to change it', async () => {
    const client = renderForm();
    client.createConnection.mockResolvedValue(sampleConnection());

    expect(screen.queryByLabelText('בורסה')).not.toBeInTheDocument();
    await fill();
    await submit();

    expect(client.createConnection).toHaveBeenCalledTimes(1);
    expect(client.createConnection).toHaveBeenCalledWith({
      botId: 'bot-1',
      exchange: 'binance',
      label: 'חשבון בוט BTC',
      subAccountRef: 'sub-1',
      apiKey: 'a-valid-looking-key',
      apiSecret: 'a-valid-looking-secret',
      riskAccepted: CURRENT_LEGAL_VERSIONS.risk,
      mode: 'manual',
    });
  });

  it('sends the mode that was chosen on the step before - automatic as well - and never a mode of its own', async () => {
    const client = renderForm('auto');
    client.createConnection.mockResolvedValue(sampleConnection());

    await fill();
    await submit();

    expect(client.createConnection).toHaveBeenCalledWith(expect.objectContaining({ mode: 'auto' }));
  });

  it('sends no network and no proof on play money: a password is never sent where it is not needed', async () => {
    const client = renderForm('manual', 'testnet');
    client.createConnection.mockResolvedValue(sampleConnection());

    expect(screen.queryByLabelText('סיסמה נוכחית')).not.toBeInTheDocument();
    await fill();
    await submit();

    const sent = client.createConnection.mock.calls[0]?.[0];
    expect(sent).not.toHaveProperty('network');
    expect(sent).not.toHaveProperty('currentPassword');
    expect(sent).not.toHaveProperty('twoFactorCode');
  });

  describe('on the real exchange', () => {
    const fillProof = async (code = '123 456') => {
      await userEvent.type(screen.getByLabelText('סיסמה נוכחית'), 'correct horse battery staple');
      await userEvent.type(screen.getByLabelText('קוד אימות'), code);
    };

    it('asks for the password and the code under the key, before the risk box', () => {
      renderForm('auto', 'mainnet');

      const password = screen.getByLabelText('סיסמה נוכחית');
      const secret = screen.getByLabelText('סוד API');
      const box = screen.getByRole('checkbox');
      expect(
        secret.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(password.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(
        screen.getByRole('group', { name: 'אישור זהות לחיבור בכסף אמיתי' }),
      ).toBeInTheDocument();
    });

    it('sends the real exchange by name with the password and the code in the same request, the code without its space', async () => {
      const client = renderForm('auto', 'mainnet');
      client.createConnection.mockResolvedValue(sampleConnection());

      await fill();
      await fillProof('123 456');
      await submit();

      expect(client.createConnection).toHaveBeenCalledTimes(1);
      expect(client.createConnection).toHaveBeenCalledWith({
        botId: 'bot-1',
        exchange: 'binance',
        label: 'חשבון בוט BTC',
        subAccountRef: 'sub-1',
        apiKey: 'a-valid-looking-key',
        apiSecret: 'a-valid-looking-secret',
        riskAccepted: CURRENT_LEGAL_VERSIONS.risk,
        mode: 'auto',
        network: 'mainnet',
        currentPassword: 'correct horse battery staple',
        twoFactorCode: '123456',
      });
    });

    it('does not send anything without both, says what is missing under each field and puts the focus on the first', async () => {
      const client = renderForm('auto', 'mainnet');

      await fill();
      await submit();

      expect(client.createConnection).not.toHaveBeenCalled();
      const password = screen.getByLabelText('סיסמה נוכחית');
      expect(password).toHaveFocus();
      expect(password).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByLabelText('קוד אימות')).toHaveAttribute('aria-invalid', 'true');
    });

    it('does not send a code that is not six digits', async () => {
      const client = renderForm('auto', 'mainnet');

      await fill();
      await fillProof('12345');
      await submit();

      expect(client.createConnection).not.toHaveBeenCalled();
      expect(screen.getByLabelText('קוד אימות')).toHaveFocus();
      expect(screen.getByLabelText('קוד אימות')).toHaveAccessibleDescription('הקוד הוא בן 6 ספרות');
    });

    it('takes a backup code when the person switches to one', async () => {
      const client = renderForm('auto', 'mainnet');
      client.createConnection.mockResolvedValue(sampleConnection());

      await fill();
      await userEvent.type(screen.getByLabelText('סיסמה נוכחית'), 'correct horse battery staple');
      await userEvent.click(screen.getByRole('button', { name: /קוד גיבוי/ }));
      await userEvent.type(screen.getByLabelText('קוד גיבוי'), 'abcde-fghjk');
      await submit();

      expect(client.createConnection).toHaveBeenCalledWith(
        expect.objectContaining({ twoFactorCode: 'abcde-fghjk', network: 'mainnet' }),
      );
    });

    it('says a wrong password under the password, drops both from memory and keeps the key for another try', async () => {
      const client = renderForm('auto', 'mainnet');
      client.createConnection.mockRejectedValue(new ApiError(401, 'INCORRECT_PASSWORD', 'x'));

      await fill();
      await fillProof();
      await submit();

      const password = await screen.findByLabelText('סיסמה נוכחית');
      await waitFor(() => expect(password).toHaveAttribute('aria-invalid', 'true'));
      expect(password).toHaveValue('');
      expect(screen.getByLabelText('קוד אימות')).toHaveValue('');
      expect(screen.getByLabelText('מפתח API')).toHaveValue('a-valid-looking-key');
      expect(screen.getByLabelText('סוד API')).toHaveValue('a-valid-looking-secret');
      expect(screen.queryByText('my bots page')).not.toBeInTheDocument();
    });

    it('says a wrong code under the code, never on top of the form', async () => {
      const client = renderForm('auto', 'mainnet');
      client.createConnection.mockRejectedValue(new ApiError(401, 'INVALID_TWO_FACTOR_CODE', 'x'));

      await fill();
      await fillProof();
      await submit();

      const code = await screen.findByLabelText('קוד אימות');
      await waitFor(() => expect(code).toHaveAttribute('aria-invalid', 'true'));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows the way to two-factor, not a new refusal, when the server says it is off', async () => {
      const client = renderForm('auto', 'mainnet');
      client.createConnection.mockRejectedValue(
        new ApiError(403, 'REAL_MONEY_TWO_FACTOR_REQUIRED', 'x'),
      );

      await fill();
      await fillProof();
      await submit();

      expect(await screen.findByRole('alert')).toHaveTextContent('להפעיל קודם אימות דו-שלבי');
    });
  });

  describe('the risk disclosure', () => {
    const fillWithoutTick = async () => {
      await userEvent.type(screen.getByLabelText('שם התת-חשבון'), 'חשבון בוט BTC');
      await userEvent.type(screen.getByLabelText('השם של התת-חשבון בבורסה'), 'sub-1');
      await userEvent.type(screen.getByLabelText('מפתח API'), 'a-valid-looking-key');
      await userEvent.type(screen.getByLabelText('סוד API'), 'a-valid-looking-secret');
    };

    it('asks for a tick next to a link to the full text, before the button', () => {
      renderForm();

      const box = screen.getByRole('checkbox', { name: /גילוי הסיכונים/ });
      expect(box).not.toBeChecked();
      expect(box).toHaveAccessibleName(/להפסיד את כל הכסף/);
      expect(screen.getByRole('link', { name: /גילוי הסיכונים/ })).toHaveAttribute(
        'href',
        '/legal/risk',
      );
      const button = screen.getByRole('button', { name: 'חיבור והתחלת מסחר' });
      expect(box.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('does not start the bot without the tick, says why, and puts the focus on the box', async () => {
      const client = renderForm();

      await fillWithoutTick();
      await submit();

      expect(client.createConnection).not.toHaveBeenCalled();
      const box = screen.getByRole('checkbox');
      expect(box).toHaveFocus();
      expect(box).toHaveAttribute('aria-invalid', 'true');
      expect(box).toHaveAccessibleDescription('יש לאשר את גילוי הסיכונים כדי להתחיל');
    });

    it('starts it once the box is ticked, with the version of the text that was on screen', async () => {
      const client = renderForm();
      client.createConnection.mockResolvedValue(sampleConnection());

      await fillWithoutTick();
      await submit();
      await userEvent.click(screen.getByRole('checkbox'));
      expect(screen.getByRole('checkbox')).not.toHaveAttribute('aria-invalid');
      await submit();

      expect(client.createConnection).toHaveBeenCalledTimes(1);
      expect(client.createConnection).toHaveBeenCalledWith(
        expect.objectContaining({ riskAccepted: CURRENT_LEGAL_VERSIONS.risk }),
      );
    });

    it('shows the answer when the text moved since the page loaded, and keeps what was typed and ticked', async () => {
      const client = renderForm();
      client.createConnection.mockRejectedValue(
        new ApiError(409, 'LEGAL_VERSION_OUTDATED', 'raw server text'),
      );

      await fill();
      await submit();

      expect(await screen.findByRole('alert')).toHaveTextContent('רעננו את הדף');
      expect(screen.getByRole('alert')).not.toHaveTextContent('raw server text');
      expect(screen.getByLabelText('מפתח API')).toHaveValue('a-valid-looking-key');
      expect(screen.getByRole('checkbox')).toBeChecked();
    });
  });

  it('moves on to the bots once started', async () => {
    const client = renderForm();
    client.createConnection.mockResolvedValue(sampleConnection());

    await fill();
    await submit();

    expect(await screen.findByText('my bots page')).toBeInTheDocument();
  });

  it('tells "בוטים" which bot was started - its id and nothing else, never the key', async () => {
    const client = renderForm();
    client.createConnection.mockResolvedValue(sampleConnection({ id: 'conn-7' }));

    await fill();
    await submit();

    const page = await screen.findByText('my bots page');
    expect(page.dataset['state']).toBe('{"startedConnectionId":"conn-7"}');
  });

  it('does not move on, and keeps what was typed, when the exchange rejects the key', async () => {
    const client = renderForm();
    client.createConnection.mockRejectedValue(new ApiError(422, 'EXCHANGE_KEY_REJECTED', 'x'));

    await fill();
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('הבורסה דחתה את המפתח');
    expect(screen.queryByText('my bots page')).not.toBeInTheDocument();
    expect(screen.getByLabelText('מפתח API')).toHaveValue('a-valid-looking-key');
    expect(screen.getByLabelText('סוד API')).toHaveValue('a-valid-looking-secret');
  });

  it('can be submitted again after a failure - a refusal leaves nothing saved to collide with', async () => {
    const client = renderForm();
    client.createConnection
      .mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE', 'x'))
      .mockResolvedValueOnce(sampleConnection());

    await fill();
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('השירות אינו זמין כרגע');
    await submit();

    expect(await screen.findByText('my bots page')).toBeInTheDocument();
    expect(client.createConnection).toHaveBeenCalledTimes(2);
  });

  it('does not call the API for an empty form, and names every missing field', async () => {
    const client = renderForm();

    await submit();

    // The error is read first and the hint stays beside it (`useFieldAria`).
    expect(screen.getByLabelText('שם התת-חשבון')).toHaveAccessibleDescription(
      `נא להזין שם לתת-החשבון ${NAME_HINT}`,
    );
    expect(screen.getByLabelText('השם של התת-חשבון בבורסה')).toHaveAccessibleDescription(
      `נא להזין את השם של התת-חשבון בבורסה ${NOTE_HINT}`,
    );
    expect(screen.getByLabelText('מפתח API')).toHaveAccessibleDescription('נא להזין מפתח API');
    expect(screen.getByLabelText('סוד API')).toHaveAccessibleDescription('נא להזין סוד API');
    expect(client.createConnection).not.toHaveBeenCalled();
  });

  it('says what each of the two names is for', () => {
    renderForm();

    expect(screen.getByLabelText('שם התת-חשבון')).toHaveAccessibleDescription(NAME_HINT);
    expect(screen.getByLabelText('השם של התת-חשבון בבורסה')).toHaveAccessibleDescription(NOTE_HINT);
  });

  it('does not call the note of the sub-account an id, and does not promise the site shows it', () => {
    renderForm();

    expect(screen.queryByLabelText(/מזהה/)).not.toBeInTheDocument();
    const note = screen.getByLabelText('השם של התת-חשבון בבורסה');
    expect(note).toHaveAccessibleDescription(
      expect.stringContaining('האתר מזהה את התת-חשבון לפי המפתח'),
    );
    expect(note).toHaveAccessibleDescription(expect.not.stringMatching(/יוצג|יופיע|תראו|מייל/));
  });

  it('lets the note follow the direction of what is typed, and sends Hebrew as it was typed', async () => {
    const client = renderForm();
    const note = screen.getByLabelText('השם של התת-חשבון בבורסה');
    expect(note).toHaveAttribute('dir', 'auto');

    await userEvent.type(screen.getByLabelText('שם התת-חשבון'), 'חשבון בוט BTC');
    await userEvent.type(note, 'בדיקה בדיקה');
    await userEvent.type(screen.getByLabelText('מפתח API'), 'a-valid-looking-key');
    await userEvent.type(screen.getByLabelText('סוד API'), 'a-valid-looking-secret');
    await userEvent.click(screen.getByRole('checkbox'));
    await submit();

    expect(client.createConnection).toHaveBeenCalledWith(
      expect.objectContaining({ subAccountRef: 'בדיקה בדיקה' }),
    );
  });

  it('counts a key without its surrounding spaces, as the API does', async () => {
    const client = renderForm();

    await userEvent.type(screen.getByLabelText('שם התת-חשבון'), 'חשבון בוט BTC');
    await userEvent.type(screen.getByLabelText('השם של התת-חשבון בבורסה'), 'sub-1');
    // Ten characters, but only blanks: nothing the exchange could have issued.
    await userEvent.type(screen.getByLabelText('מפתח API'), '          ');
    await userEvent.type(screen.getByLabelText('סוד API'), 'a-valid-looking-secret');
    await submit();

    expect(screen.getByText('נא להזין מפתח API')).toBeInTheDocument();
    expect(client.createConnection).not.toHaveBeenCalled();
  });

  it('maps a VALIDATION_ERROR field back onto the matching input', async () => {
    const client = renderForm();
    client.createConnection.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'x', [{ path: 'label', message: 'too short' }]),
    );

    await fill();
    await submit();

    expect(await screen.findByLabelText('שם התת-חשבון')).toHaveAccessibleDescription(
      `השם אינו תקין ${NAME_HINT}`,
    );
    expect(screen.queryByText('my bots page')).not.toBeInTheDocument();
  });

  it('names the note of the sub-account by its new name when the API refuses it', async () => {
    const client = renderForm();
    client.createConnection.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'x', [{ path: 'subAccountRef', message: 'too long' }]),
    );

    await fill();
    await submit();

    expect(await screen.findByLabelText('השם של התת-חשבון בבורסה')).toHaveAccessibleDescription(
      `השם של התת-חשבון בבורסה אינו תקין ${NOTE_HINT}`,
    );
  });

  it('refuses a note longer than the API takes, in words that fit a note', async () => {
    const client = renderForm();

    await userEvent.type(screen.getByLabelText('שם התת-חשבון'), 'חשבון בוט BTC');
    await userEvent.click(screen.getByLabelText('השם של התת-חשבון בבורסה'));
    await userEvent.paste('x'.repeat(201));
    await submit();

    expect(screen.getByText('הטקסט יכול להכיל עד 200 תווים')).toBeInTheDocument();
    expect(client.createConnection).not.toHaveBeenCalled();
  });

  it.each([
    [503, 'SERVICE_UNAVAILABLE', 'השירות אינו זמין כרגע'],
    [422, 'WITHDRAWAL_PERMISSION_DETECTED', 'מאפשר משיכת כספים'],
    [409, 'EXCHANGE_ACCOUNT_TAKEN', 'תת-החשבון הזה כבר מחובר לאתר'],
    [409, 'ALREADY_CONNECTED_TO_BOT', 'כבר יש לכם בוט על האסטרטגיה הזו'],
    [409, 'BOT_NOT_ACTIVE', 'האסטרטגיה אינה פעילה'],
    [422, 'EXCHANGE_NOT_SUPPORTED_BY_BOT', 'אינה נתמכת על ידי האסטרטגיה'],
  ])('shows a friendly message for %i %s', async (status, code, message) => {
    const client = renderForm();
    client.createConnection.mockRejectedValue(new ApiError(status, code, 'x'));

    await fill();
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByText('my bots page')).not.toBeInTheDocument();
  });

  it('redirects to /verify-email when starting reports an unverified email', async () => {
    const client = renderForm();
    client.createConnection.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'x'));

    await fill();
    await submit();

    expect(await screen.findByText('verify page')).toBeInTheDocument();
  });
});
