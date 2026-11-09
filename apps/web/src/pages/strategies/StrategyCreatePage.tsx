import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link } from 'react-router';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button, buttonClassName } from '../../components/ui/Button.js';
import { CopyButton } from '../../components/ui/CopyButton.js';
import { Input } from '../../components/ui/Input.js';
import { Layout } from '../../components/layout/Layout.js';
import { Textarea } from '../../components/ui/Textarea.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import {
  validateBotKey,
  validateBotName,
  validateBotSymbol,
  validateBotTimeframe,
  validateDescription,
  validateImageUrl,
  validateShortDescription,
} from './validation.js';

type Field =
  'key' | 'name' | 'symbol' | 'timeframe' | 'shortDescription' | 'description' | 'imageUrl';
type Values = Record<Field, string>;
type Errors = Partial<Record<Field, string | undefined>>;

const EMPTY: Values = {
  key: '',
  name: '',
  symbol: '',
  timeframe: '',
  shortDescription: '',
  description: '',
  imageUrl: '',
};

const SERVER_FIELD_MESSAGES: Readonly<Record<Field, string>> = {
  key: 'המזהה אינו תקין',
  name: 'השם אינו תקין',
  symbol: 'הסימבול אינו תקין',
  timeframe: 'טווח הזמן אינו תקין',
  shortDescription: 'התיאור הקצר אינו תקין',
  description: 'התיאור אינו תקין',
  imageUrl: 'קישור התמונה אינו תקין',
};

const validate = (values: Values): Errors => ({
  key: validateBotKey(values.key),
  name: validateBotName(values.name),
  symbol: validateBotSymbol(values.symbol),
  timeframe: validateBotTimeframe(values.timeframe),
  shortDescription: validateShortDescription(values.shortDescription),
  description: validateDescription(values.description),
  imageUrl: validateImageUrl(values.imageUrl),
});

const hasErrors = (errors: Errors): boolean =>
  Object.values(errors).some((message) => message !== undefined);

export const StrategyCreatePage = () => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<{ id: string; webhookSecret: string } | null>(null);

  const update = (field: Field) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showFailure = (error: unknown) => {
    const invalid = invalidFieldsOf(error);
    if (invalid.size > 0) {
      const next: Errors = {};
      for (const field of Object.keys(EMPTY) as Field[]) {
        if (invalid.has(field)) next[field] = SERVER_FIELD_MESSAGES[field];
      }
      setErrors(next);
      if (hasErrors(next)) return;
    }
    setFormError(describeError(error));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    const nextErrors = validate(values);
    if (hasErrors(nextErrors)) {
      setErrors(nextErrors);
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      const { bot, webhookSecret } = await client.admin.createBot({
        key: values.key.trim(),
        name: values.name.trim(),
        symbol: values.symbol.trim(),
        timeframe: values.timeframe.trim(),
        ...(values.shortDescription.trim() !== ''
          ? { shortDescription: values.shortDescription.trim() }
          : {}),
        ...(values.description.trim() !== '' ? { description: values.description.trim() } : {}),
        ...(values.imageUrl.trim() !== '' ? { imageUrl: values.imageUrl.trim() } : {}),
      });
      setCreated({ id: bot.id, webhookSecret });
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      showFailure(error);
      focusFirstInvalid();
    } finally {
      setSubmitting(false);
    }
  };

  if (created !== null) {
    return (
      <Layout title="האסטרטגיה נוצרה">
        <Alert tone="success">
          האסטרטגיה נוצרה בהצלחה, כטיוטה. פרסמו אותה מדף האסטרטגיה כשהיא מוכנה.
        </Alert>

        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">סוד ה-webhook</p>
          <p className="text-sm text-down">
            מוצג פעם אחת בלבד ולא ניתן לשחזר אותו - שמרו אותו עכשיו.
          </p>
          <div className="flex items-center gap-2">
            <code
              dir="ltr"
              className="min-w-0 flex-1 select-all break-all rounded-xl border border-line bg-surface-secondary px-4 py-2.5 text-sm"
            >
              {created.webhookSecret}
            </code>
            <CopyButton value={created.webhookSecret} />
          </div>
        </div>

        <Link to={`/strategies/${created.id}`} className={buttonClassName('primary', 'w-full')}>
          למעבר לדף האסטרטגיה
        </Link>
      </Layout>
    );
  }

  return (
    <Layout title="אסטרטגיה חדשה">
      <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        {formError !== null && <Alert tone="error">{formError}</Alert>}

        <Input
          label="מזהה (key)"
          name="key"
          dir="ltr"
          hint="קבוע לאחר היצירה - זה מה ש-TradingView ישלח בכל התראה"
          value={values.key}
          onChange={update('key')}
          error={errors.key}
          readOnly={submitting}
        />
        <Input
          label="שם"
          name="name"
          value={values.name}
          onChange={update('name')}
          error={errors.name}
          readOnly={submitting}
        />
        <Input
          label="סימבול"
          name="symbol"
          dir="ltr"
          placeholder="BTCUSDT"
          value={values.symbol}
          onChange={update('symbol')}
          error={errors.symbol}
          readOnly={submitting}
        />
        <Input
          label="טווח זמן"
          name="timeframe"
          dir="ltr"
          placeholder="1D"
          value={values.timeframe}
          onChange={update('timeframe')}
          error={errors.timeframe}
          readOnly={submitting}
        />
        <Input
          label="תיאור קצר"
          name="shortDescription"
          value={values.shortDescription}
          onChange={update('shortDescription')}
          error={errors.shortDescription}
          readOnly={submitting}
        />
        <Textarea
          label="תיאור מלא"
          name="description"
          value={values.description}
          onChange={update('description')}
          error={errors.description}
          readOnly={submitting}
        />
        <Input
          label="קישור לתמונה"
          name="imageUrl"
          dir="ltr"
          value={values.imageUrl}
          onChange={update('imageUrl')}
          error={errors.imageUrl}
          readOnly={submitting}
        />

        <Button type="submit" loading={submitting} className="mt-1 w-full">
          יצירת אסטרטגיה
        </Button>
      </form>
    </Layout>
  );
};
