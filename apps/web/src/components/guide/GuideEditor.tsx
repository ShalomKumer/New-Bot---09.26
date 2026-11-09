import { GUIDE_LIMITS, EXCHANGE_NAMES } from '@app/shared';
import { Alert } from '../ui/Alert.js';
import { Button, buttonClassName } from '../ui/Button.js';
import { Input } from '../ui/Input.js';
import { TextButton } from '../ui/TextButton.js';
import { emptyParagraph, emptyStep, moveItem, removeAt, replaceAt } from './guideDraft.js';
import { ACCEPTED_TYPES } from './guideUpload.js';
import { useGuideEditor, type GuideEditorProps } from './useGuideEditor.js';
import { BlockEditor } from './BlockEditor.js';

/**
 * Admin-only editor for one exchange's connection guide: steps, each made of paragraphs and
 * screenshots that can be edited, reordered and removed one by one. Nothing is saved until
 * "שמירת המדריך"; leaving discards the draft. The API re-checks every rule shown here.
 */
export const GuideEditor = (props: GuideEditorProps) => {
  const {
    exchange,
    onCancel,
    onReload,
    client,
    headingRef,
    steps,
    setSteps,
    problems,
    error,
    conflict,
    saving,
    uploadingStep,
    confirmingCancel,
    setConfirmingCancel,
    announcement,
    busy,
    dirty,
    updateStep,
    updateBlocks,
    handleUpload,
    handleSave,
  } = useGuideEditor(props);

  return (
    <div className="flex flex-col gap-6">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="text-xl font-semibold tracking-tight outline-none"
      >
        עריכת המדריך ל-{EXCHANGE_NAMES[exchange]}
      </h2>

      <Alert tone="info">
        המדריך משותף לכל האסטרטגיות בבורסה הזו, וכל משתמש מחובר רואה אותו. לפני העלאת צילום מסך
        הסתירו בו מפתחות API, סודות, כתובות אימייל ומספרי חשבון אמיתיים.
      </Alert>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {steps.length === 0 && <p className="text-ink-muted">עדיין אין שלבים במדריך.</p>}

      <ol role="list" className="flex flex-col gap-6">
        {steps.map((step, index) => {
          const stepNumber = index + 1;
          return (
            <li key={step.id} className="flex flex-col gap-4 rounded-xl border border-line p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold tracking-tight">שלב {stepNumber}</h3>
                <div className="flex flex-wrap items-center">
                  <TextButton
                    disabled={busy || index === 0}
                    aria-label={`הזזת שלב ${stepNumber} למעלה`}
                    onClick={() => setSteps((current) => moveItem(current, index, -1))}
                  >
                    למעלה
                  </TextButton>
                  <TextButton
                    disabled={busy || index === steps.length - 1}
                    aria-label={`הזזת שלב ${stepNumber} למטה`}
                    onClick={() => setSteps((current) => moveItem(current, index, 1))}
                  >
                    למטה
                  </TextButton>
                  <TextButton
                    tone="danger"
                    disabled={busy}
                    aria-label={`מחיקת שלב ${stepNumber}`}
                    onClick={() => setSteps((current) => removeAt(current, index))}
                  >
                    מחיקת השלב
                  </TextButton>
                </div>
              </div>

              <Input
                label={`כותרת שלב ${stepNumber}`}
                value={step.title}
                maxLength={GUIDE_LIMITS.titleMax}
                disabled={busy}
                onChange={(event) => updateStep(index, { ...step, title: event.target.value })}
              />

              {step.blocks.length > 0 && (
                <ul role="list" className="flex flex-col gap-3">
                  {step.blocks.map((block, blockIndex) => (
                    <BlockEditor
                      key={block.id}
                      block={block}
                      stepNumber={stepNumber}
                      itemNumber={blockIndex + 1}
                      isFirst={blockIndex === 0}
                      isLast={blockIndex === step.blocks.length - 1}
                      imageUrl={client.guideImageUrl}
                      disabled={busy}
                      onChange={(next) =>
                        updateBlocks(index, replaceAt(step.blocks, blockIndex, next))
                      }
                      onMove={(delta) =>
                        updateBlocks(index, moveItem(step.blocks, blockIndex, delta))
                      }
                      onRemove={() => updateBlocks(index, removeAt(step.blocks, blockIndex))}
                    />
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  disabled={busy || step.blocks.length >= GUIDE_LIMITS.maxBlocksPerStep}
                  onClick={() => updateBlocks(index, [...step.blocks, emptyParagraph()])}
                >
                  הוספת פסקה
                </Button>
                <label
                  className={`${buttonClassName('secondary', 'cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent')}${
                    busy || step.blocks.length >= GUIDE_LIMITS.maxBlocksPerStep
                      ? ' pointer-events-none opacity-50'
                      : ''
                  }`}
                >
                  {uploadingStep === step.id ? 'מעלה תמונה...' : 'הוספת תמונה'}
                  <input
                    type="file"
                    accept={ACCEPTED_TYPES.join(',')}
                    aria-label={`הוספת תמונה לשלב ${stepNumber}`}
                    disabled={busy || step.blocks.length >= GUIDE_LIMITS.maxBlocksPerStep}
                    onChange={(event) => void handleUpload(index, event)}
                    className="sr-only"
                  />
                </label>
              </div>
            </li>
          );
        })}
      </ol>

      <div>
        <Button
          variant="secondary"
          disabled={busy || steps.length >= GUIDE_LIMITS.maxSteps}
          onClick={() => setSteps((current) => [...current, emptyStep()])}
        >
          הוספת שלב
        </Button>
      </div>

      {problems.length > 0 && (
        <Alert tone="error">
          <p className="font-medium">יש לתקן לפני השמירה:</p>
          <ul role="list" className="mt-1 list-disc ps-5">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </Alert>
      )}
      {error !== null && <Alert tone="error">{error}</Alert>}
      {conflict && (
        <div>
          <Button variant="secondary" onClick={onReload}>
            טעינת הגרסה העדכנית
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
        <Button
          onClick={() => void handleSave()}
          loading={saving}
          disabled={uploadingStep !== null}
        >
          שמירת המדריך
        </Button>
        {confirmingCancel ? (
          <>
            <span className="text-sm text-ink-muted">לבטל את השינויים שלא נשמרו?</span>
            <Button variant="secondary" disabled={saving} onClick={onCancel}>
              כן, לבטל
            </Button>
            <Button variant="secondary" autoFocus onClick={() => setConfirmingCancel(false)}>
              להמשיך לערוך
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            disabled={saving}
            onClick={() => (dirty ? setConfirmingCancel(true) : onCancel())}
          >
            ביטול
          </Button>
        )}
      </div>
    </div>
  );
};
