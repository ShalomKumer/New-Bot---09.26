import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert.js';
import { Button, buttonClassName } from '../../components/ui/Button.js';
import { CopyButton } from '../../components/ui/CopyButton.js';
import { Input } from '../../components/ui/Input.js';
import { Layout } from '../../components/layout/Layout.js';
import { Textarea } from '../../components/ui/Textarea.js';
import { useStrategyCreatePage } from './useStrategyCreatePage.js';

/**
 * The page where an admin creates a strategy: the form, and then the webhook secret, shown once.
 */
export const StrategyCreatePage = () => {
  const { formRef, values, errors, formError, submitting, created, update, handleSubmit } =
    useStrategyCreatePage();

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
