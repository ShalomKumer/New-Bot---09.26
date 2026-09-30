import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { BOT_STATUS_TRANSITIONS } from '@app/shared';
import type { BotStatus } from '@app/shared';
import type { AdminBot } from '../../../api/botsClient.js';
import { invalidFieldsOf } from '../../../api/fieldErrors.js';
import { ApiError } from '../../../api/http.js';
import { describeError } from '../../../api/messages.js';
import { Alert } from '../../../components/Alert.js';
import { Button } from '../../../components/Button.js';
import { CopyButton } from '../../../components/CopyButton.js';
import { Input } from '../../../components/Input.js';
import { Layout } from '../../../components/Layout.js';
import { LoadingState } from '../../../components/LoadingState.js';
import { useBotsClient } from '../../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';
import { NotFoundPage } from '../../NotFoundPage.js';
import { BOT_STATUS_LABELS, BOT_STATUS_TONES } from './statusDisplay.js';
import {
  validateBotName,
  validateBotSymbol,
  validateBotTimeframe,
  validateDescription,
  validateImageUrl,
  validateShortDescription,
} from './validation.js';

type EditField = 'name' | 'symbol' | 'timeframe' | 'shortDescription' | 'description' | 'imageUrl';
type Values = Record<EditField, string>;
type Errors = Partial<Record<EditField, string | undefined>>;

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'not-found' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly bot: AdminBot };

const valuesOf = (bot: AdminBot): Values => ({
  name: bot.name,
  symbol: bot.symbol,
  timeframe: bot.timeframe,
  shortDescription: bot.shortDescription ?? '',
  description: bot.description ?? '',
  imageUrl: bot.imageUrl ?? '',
});

const SERVER_FIELD_MESSAGES: Readonly<Record<EditField, string>> = {
  name: 'השם אינו תקין',
  symbol: 'הסימבול אינו תקין',
  timeframe: 'טווח הזמן אינו תקין',
  shortDescription: 'התיאור הקצר אינו תקין',
  description: 'התיאור אינו תקין',
  imageUrl: 'קישור התמונה אינו תקין',
};

const validate = (values: Values): Errors => ({
  name: validateBotName(values.name),
  symbol: validateBotSymbol(values.symbol),
  timeframe: validateBotTimeframe(values.timeframe),
  shortDescription: validateShortDescription(values.shortDescription),
  description: validateDescription(values.description),
  imageUrl: validateImageUrl(values.imageUrl),
});

const hasErrors = (errors: Errors): boolean =>
  Object.values(errors).some((message) => message !== undefined);

const STATUS_ACTION_LABELS: Readonly<Partial<Record<BotStatus, string>>> = {
  active: 'הפעלה',
  paused: 'השהיה',
  retired: 'הוצאה משימוש',
};

export const AdminBotDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const client = useBotsClient();
  const navigate = useNavigate();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [values, setValues] = useState<Values | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [statusError, setStatusError] = useState<string | null>(null);
  const [changingStatus, setChangingStatus] = useState(false);
  const [confirmingRetire, setConfirmingRetire] = useState(false);

  const [rotating, setRotating] = useState(false);
  const [rotateError, setRotateError] = useState<string | null>(null);
  const [rotatedSecret, setRotatedSecret] = useState<string | null>(null);
  const [confirmingRotate, setConfirmingRotate] = useState(false);

  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;

    client.admin
      .getBot(id)
      .then((bot) => {
        if (cancelled) return;
        setLoad({ status: 'ready', bot });
        setValues(valuesOf(bot));
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        if (error instanceof ApiError && error.status === 404) {
          setLoad({ status: 'not-found' });
          return;
        }
        setLoad({ status: 'error', message: describeError(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [id, client, redirectOnUnverified]);

  if (id === undefined || load.status === 'not-found') return <NotFoundPage />;
  if (load.status === 'loading') {
    return (
      <Layout title="בוט">
        <LoadingState />
      </Layout>
    );
  }
  if (load.status === 'error') {
    return (
      <Layout title="בוט">
        <Alert tone="error">{load.message}</Alert>
      </Layout>
    );
  }

  const { bot } = load;
  const currentValues = values ?? valuesOf(bot);
  const nextStatuses = BOT_STATUS_TRANSITIONS[bot.status];
  // A save and a status change each replace `load.bot` with the server's
  // answer; if both were in flight, whichever response landed last would
  // overwrite the other and the page could show a stale status or stale fields.
  const mutating = saving || changingStatus;

  const update = (field: EditField) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    // Updater form, not `{ ...currentValues, ... }`: two onChange events firing
    // in the same tick (e.g. password-manager autofill across several fields)
    // would otherwise all close over the same render's currentValues and the
    // second setValues would overwrite the first with stale data.
    setValues((current) => ({ ...(current ?? valuesOf(bot)), [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    const invalid = invalidFieldsOf(error);
    if (invalid.size > 0) {
      const next: Errors = {};
      for (const field of Object.keys(currentValues) as EditField[]) {
        if (invalid.has(field)) next[field] = SERVER_FIELD_MESSAGES[field];
      }
      setErrors(next);
      if (hasErrors(next)) return;
    }
    setFormError(describeError(error));
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validate(currentValues);
    if (hasErrors(nextErrors)) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const updated = await client.admin.updateBot(bot.id, {
        name: currentValues.name.trim(),
        symbol: currentValues.symbol.trim(),
        timeframe: currentValues.timeframe.trim(),
        // Sent even when empty, unlike imageUrl below: the API accepts an
        // empty string for these two (no .min() on either schema), so this
        // is how an admin clears one that was previously set. Omitting them
        // when blank - as imageUrl still must, since the API validates a
        // non-empty one as a URL and rejects '' - would silently keep the
        // old value instead of clearing it.
        shortDescription: currentValues.shortDescription.trim(),
        description: currentValues.description.trim(),
        ...(currentValues.imageUrl.trim() !== ''
          ? { imageUrl: currentValues.imageUrl.trim() }
          : {}),
      });
      setLoad({ status: 'ready', bot: updated });
      setValues(valuesOf(updated));
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      showFailure(error);
    } finally {
      setSaving(false);
    }
  };

  const handleChangeStatus = async (next: BotStatus) => {
    setChangingStatus(true);
    setStatusError(null);
    try {
      const updated = await client.admin.changeBotStatus(bot.id, next);
      setLoad({ status: 'ready', bot: updated });
      setConfirmingRetire(false);
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      setStatusError(describeError(error));
    } finally {
      setChangingStatus(false);
    }
  };

  const handleRotateSecret = async () => {
    setRotating(true);
    setRotateError(null);
    try {
      const { webhookSecret } = await client.admin.rotateBotSecret(bot.id);
      setRotatedSecret(webhookSecret);
      setConfirmingRotate(false);
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      setRotateError(describeError(error));
    } finally {
      setRotating(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await client.admin.deleteBot(bot.id);
      navigate('/admin/bots', { replace: true });
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      setDeleting(false);
      setDeleteError(describeError(error));
    }
  };

  return (
    <Layout title={bot.name} maxWidth="lg">
      <div className="flex items-center justify-between gap-4">
        <p dir="ltr" className="text-end text-sm text-ink-muted">
          {bot.key}
        </p>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${BOT_STATUS_TONES[bot.status]}`}
        >
          {BOT_STATUS_LABELS[bot.status]}
        </span>
      </div>

      <section className="flex flex-col gap-3 border-t border-line pt-6">
        <h2 className="text-lg font-semibold tracking-tight">סטטוס</h2>

        {statusError !== null && <Alert tone="error">{statusError}</Alert>}

        {nextStatuses.length === 0 ? (
          <p className="text-sm text-ink-muted">
            בוט שהוצא משימוש הוא סופי ולא ניתן להזיז אותו שוב.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {nextStatuses.map((next) =>
              next === 'retired' ? (
                <div key={next} className="flex items-center gap-2">
                  {confirmingRetire ? (
                    <>
                      <span className="text-sm text-ink-muted">בטוחים? הפעולה סופית.</span>
                      <Button
                        variant="secondary"
                        loading={changingStatus}
                        disabled={mutating}
                        onClick={() => handleChangeStatus(next)}
                        className="h-9 px-4 text-sm"
                      >
                        כן, להוציא משימוש
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={changingStatus}
                        onClick={() => setConfirmingRetire(false)}
                        className="h-9 px-4 text-sm"
                      >
                        ביטול
                      </Button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingRetire(true)}
                      className="text-sm font-medium text-down underline-offset-4 hover:underline"
                    >
                      {STATUS_ACTION_LABELS[next]}
                    </button>
                  )}
                </div>
              ) : (
                <Button
                  key={next}
                  variant="secondary"
                  loading={changingStatus}
                  disabled={mutating}
                  onClick={() => handleChangeStatus(next)}
                  className="h-9 px-4 text-sm"
                >
                  {STATUS_ACTION_LABELS[next]}
                </Button>
              ),
            )}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4 border-t border-line pt-6">
        <h2 className="text-lg font-semibold tracking-tight">פרטים</h2>

        {bot.status === 'retired' ? (
          <p className="text-sm text-ink-muted">בוט שהוצא משימוש אינו ניתן לעריכה.</p>
        ) : (
          <form noValidate onSubmit={handleSave} className="flex flex-col gap-5">
            {formError !== null && <Alert tone="error">{formError}</Alert>}

            <Input
              label="שם"
              name="name"
              value={currentValues.name}
              onChange={update('name')}
              error={errors.name}
              disabled={saving}
            />
            <Input
              label="סימבול"
              name="symbol"
              dir="ltr"
              value={currentValues.symbol}
              onChange={update('symbol')}
              error={errors.symbol}
              disabled={saving}
            />
            <Input
              label="טווח זמן"
              name="timeframe"
              dir="ltr"
              value={currentValues.timeframe}
              onChange={update('timeframe')}
              error={errors.timeframe}
              disabled={saving}
            />
            <Input
              label="תיאור קצר"
              name="shortDescription"
              value={currentValues.shortDescription}
              onChange={update('shortDescription')}
              error={errors.shortDescription}
              disabled={saving}
            />
            <Input
              label="תיאור מלא"
              name="description"
              value={currentValues.description}
              onChange={update('description')}
              error={errors.description}
              disabled={saving}
            />
            <Input
              label="קישור לתמונה"
              name="imageUrl"
              dir="ltr"
              value={currentValues.imageUrl}
              onChange={update('imageUrl')}
              error={errors.imageUrl}
              disabled={saving}
            />

            <Button type="submit" loading={saving} disabled={mutating} className="mt-1 w-full">
              שמירה
            </Button>
          </form>
        )}
      </section>

      <section className="flex flex-col gap-3 border-t border-line pt-6">
        <h2 className="text-lg font-semibold tracking-tight">סוד ה-webhook</h2>

        {rotateError !== null && <Alert tone="error">{rotateError}</Alert>}

        {rotatedSecret !== null ? (
          <div className="flex flex-col gap-1.5">
            <p className="text-sm text-down">
              מוצג פעם אחת בלבד ולא ניתן לשחזר אותו - שמרו אותו עכשיו.
            </p>
            <div className="flex items-center gap-2">
              <code
                dir="ltr"
                className="flex-1 truncate rounded-xl border border-line bg-surface-secondary px-4 py-2.5 text-sm"
              >
                {rotatedSecret}
              </code>
              <CopyButton value={rotatedSecret} />
            </div>
          </div>
        ) : confirmingRotate ? (
          <div className="flex items-center gap-2">
            <span className="text-sm text-ink-muted">הסוד הקודם יפסיק לעבוד מיד. להחליף?</span>
            <Button
              variant="secondary"
              loading={rotating}
              onClick={handleRotateSecret}
              className="h-9 px-4 text-sm"
            >
              כן, להחליף
            </Button>
            <Button
              variant="secondary"
              disabled={rotating}
              onClick={() => setConfirmingRotate(false)}
              className="h-9 px-4 text-sm"
            >
              ביטול
            </Button>
          </div>
        ) : (
          <Button
            variant="secondary"
            onClick={() => setConfirmingRotate(true)}
            className="self-start"
          >
            החלפת הסוד
          </Button>
        )}
      </section>

      {bot.status === 'draft' && (
        <section className="flex flex-col gap-3 border-t border-line pt-6">
          <h2 className="text-lg font-semibold tracking-tight">מחיקה</h2>

          {deleteError !== null && <Alert tone="error">{deleteError}</Alert>}

          {confirmingDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-sm text-ink-muted">למחוק את הבוט לצמיתות?</span>
              <Button
                variant="secondary"
                loading={deleting}
                onClick={handleDelete}
                className="h-9 px-4 text-sm"
              >
                כן, למחוק
              </Button>
              <Button
                variant="secondary"
                disabled={deleting}
                onClick={() => setConfirmingDelete(false)}
                className="h-9 px-4 text-sm"
              >
                ביטול
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="self-start text-sm font-medium text-down underline-offset-4 hover:underline"
            >
              מחיקת הטיוטה
            </button>
          )}
        </section>
      )}
    </Layout>
  );
};
