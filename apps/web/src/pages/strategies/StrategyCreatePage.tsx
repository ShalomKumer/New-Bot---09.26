import { Link } from 'react-router';
import { ArrowLeftIcon } from '../../dna/icons/icons.js';
import { PageShell } from '../../dna/shell/PageShell.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { Textarea } from '../../dna/ui/fields/Textarea.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import { STRATEGIES_TITLE } from '../../trading/content.js';
import { TimeframeField } from '../../trading/timeframes/TimeframeField.js';
import {
  CREATE_SUBMIT,
  CREATE_TITLE,
  DESCRIPTION_LABEL,
  KEY_HINT,
  KEY_LABEL,
  NAME_LABEL,
  OPTIONAL_HINT,
  SHORT_DESCRIPTION_LABEL,
  SYMBOL_LABEL,
} from './createContent.js';
import { StrategyCreated } from './StrategyCreated.js';
import { useStrategyCreatePage } from './useStrategyCreatePage.js';

/**
 * The page where an operator creates a strategy (docs/design/trading.md, round 4): one clean card, no character, no sticker. Name, pair,
 * time frame (a select of the list the operator keeps), the identifier, and two descriptions that can stay empty. The only filled button is
 * "יצירת אסטרטגיה"; every field has its label, and its hint and error are tied to it. While it is sent the fields are read-only and the
 * select holds itself, so that the focus is never dropped. When it works, the webhook secret is shown once.
 */
export const StrategyCreatePage = () => {
  const {
    formRef,
    values,
    errors,
    formError,
    submitting,
    created,
    update,
    setTimeframe,
    handleSubmit,
  } = useStrategyCreatePage();

  if (created !== null)
    return (
      <StrategyCreated
        id={created.id}
        strategyKey={created.key}
        webhookSecret={created.webhookSecret}
      />
    );

  return (
    <PageShell title={CREATE_TITLE}>
      <div className="flex w-full max-w-3xl flex-col gap-6 pb-8">
        <Link to="/strategies" className={textActionClassName('link', '-ms-2.5 self-start')}>
          <ArrowLeftIcon className="me-1.5" />
          {STRATEGIES_TITLE}
        </Link>
        {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
        <h1 tabIndex={-1} className="font-display text-display outline-none">
          {CREATE_TITLE}
        </h1>

        <Card>
          <form
            ref={formRef}
            noValidate
            onSubmit={handleSubmit}
            className="flex flex-col gap-(--sp-field)"
          >
            {formError !== null && <Alert tone="error">{formError}</Alert>}

            <Input
              label={NAME_LABEL}
              name="name"
              value={values.name}
              onChange={update('name')}
              error={errors.name}
              readOnly={submitting}
            />
            <Input
              label={SYMBOL_LABEL}
              name="symbol"
              dir="ltr"
              placeholder="BTCUSDT"
              value={values.symbol}
              onChange={update('symbol')}
              error={errors.symbol}
              readOnly={submitting}
            />
            <TimeframeField
              value={values.timeframe}
              onChange={setTimeframe}
              error={errors.timeframe}
              locked={submitting}
              editorHeading={2}
              keepsUnlisted={false}
            />
            <Input
              label={KEY_LABEL}
              name="key"
              dir="ltr"
              hint={KEY_HINT}
              value={values.key}
              onChange={update('key')}
              error={errors.key}
              readOnly={submitting}
            />
            <Input
              label={SHORT_DESCRIPTION_LABEL}
              name="shortDescription"
              hint={OPTIONAL_HINT}
              value={values.shortDescription}
              onChange={update('shortDescription')}
              error={errors.shortDescription}
              readOnly={submitting}
            />
            <Textarea
              label={DESCRIPTION_LABEL}
              name="description"
              hint={OPTIONAL_HINT}
              value={values.description}
              onChange={update('description')}
              error={errors.description}
              readOnly={submitting}
            />

            <Button
              type="submit"
              loading={submitting}
              className="w-full sm:w-auto sm:self-start sm:px-12"
            >
              {CREATE_SUBMIT}
            </Button>
          </form>
        </Card>
      </div>
    </PageShell>
  );
};
