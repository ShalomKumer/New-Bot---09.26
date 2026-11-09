import { useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  GUIDE_IMAGE_CONTENT_TYPES,
  GUIDE_IMAGE_MAX_BYTES,
  GUIDE_LIMITS,
  EXCHANGE_NAMES,
} from '@app/shared';
import type { ExchangeId, GuideBlock, GuideStep } from '@app/shared';
import type { Guide } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../ui/Alert.js';
import { Button, buttonClassName } from '../ui/Button.js';
import { Input } from '../ui/Input.js';
import { TextButton } from '../ui/TextButton.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useFocusOnMount } from '../../hooks/useFocusOnMount.js';
import {
  emptyParagraph,
  emptyStep,
  imageBlock,
  moveItem,
  removeAt,
  replaceAt,
  validateGuide,
} from './guideDraft.js';

const ACCEPTED_TYPES: readonly string[] = GUIDE_IMAGE_CONTENT_TYPES;
const MAX_MB = GUIDE_IMAGE_MAX_BYTES / (1024 * 1024);

const textareaClass =
  'min-h-24 w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-base text-ink transition-colors focus:outline-2 focus:outline-offset-0 focus:outline-accent disabled:cursor-not-allowed disabled:opacity-50';

export interface GuideEditorProps {
  readonly exchange: ExchangeId;
  readonly guide: Guide;
  readonly onSaved: (guide: Guide) => void;
  readonly onCancel: () => void;
  /** Throw away this draft and show what is saved now (after someone else saved first). */
  readonly onReload: () => void;
}

interface BlockEditorProps {
  readonly block: GuideBlock;
  readonly stepNumber: number;
  readonly itemNumber: number;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly imageUrl: (imageId: string) => string;
  readonly disabled: boolean;
  readonly onChange: (block: GuideBlock) => void;
  readonly onMove: (delta: -1 | 1) => void;
  readonly onRemove: () => void;
}

/** The editor of one block of a step - its text, or its picture with the alt text - and the buttons that move or remove it. */
const BlockEditor = ({
  block,
  stepNumber,
  itemNumber,
  isFirst,
  isLast,
  imageUrl,
  disabled,
  onChange,
  onMove,
  onRemove,
}: BlockEditorProps) => {
  const where = `פריט ${itemNumber} בשלב ${stepNumber}`;

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line p-4">
      {block.type === 'paragraph' ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`text-${block.id}`} className="text-sm font-medium">
            פסקה ({where})
          </label>
          <textarea
            id={`text-${block.id}`}
            value={block.text}
            maxLength={GUIDE_LIMITS.paragraphMax}
            disabled={disabled}
            onChange={(event) => onChange({ ...block, text: event.target.value })}
            className={textareaClass}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <img
            src={imageUrl(block.imageId)}
            alt={block.alt}
            className="max-h-64 w-full rounded-lg border border-line object-contain"
          />
          <Input
            label={`תיאור התמונה, לקוראי מסך (${where})`}
            value={block.alt}
            maxLength={GUIDE_LIMITS.altMax}
            disabled={disabled}
            onChange={(event) => onChange({ ...block, alt: event.target.value })}
          />
        </div>
      )}

      <div className="-ms-3 flex flex-wrap items-center">
        <TextButton
          disabled={disabled || isFirst}
          aria-label={`הזזת ${where} למעלה`}
          onClick={() => onMove(-1)}
        >
          למעלה
        </TextButton>
        <TextButton
          disabled={disabled || isLast}
          aria-label={`הזזת ${where} למטה`}
          onClick={() => onMove(1)}
        >
          למטה
        </TextButton>
        <TextButton
          tone="danger"
          disabled={disabled}
          aria-label={`${block.type === 'image' ? 'הסרת התמונה' : 'מחיקת הפסקה'} (${where})`}
          onClick={onRemove}
        >
          {block.type === 'image' ? 'הסרת התמונה' : 'מחיקת הפסקה'}
        </TextButton>
      </div>
    </li>
  );
};

/**
 * Admin-only editor for one exchange's connection guide: steps, each made of paragraphs and
 * screenshots that can be edited, reordered and removed one by one. Nothing is saved until
 * "שמירת המדריך"; leaving discards the draft. The API re-checks every rule shown here.
 */
export const GuideEditor = ({ exchange, guide, onSaved, onCancel, onReload }: GuideEditorProps) => {
  const client = useBotsClient();
  const headingRef = useFocusOnMount<HTMLHeadingElement>();

  const [steps, setSteps] = useState<GuideStep[]>(() => guide.steps.map((step) => ({ ...step })));
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingStep, setUploadingStep] = useState<string | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  // Read out by screen readers: the upload button's own label changes silently while it works.
  const [announcement, setAnnouncement] = useState('');

  const busy = saving || uploadingStep !== null;
  const dirty = JSON.stringify(steps) !== JSON.stringify(guide.steps);

  const updateStep = (index: number, step: GuideStep) =>
    setSteps((current) => replaceAt(current, index, step));

  const updateBlocks = (index: number, blocks: GuideBlock[]) => {
    const step = steps[index];
    if (step !== undefined) updateStep(index, { ...step, blocks });
  };

  const handleUpload = async (index: number, event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = '';
    const step = steps[index];
    if (file === undefined || step === undefined) return;

    setError(null);
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError('אפשר להעלות רק תמונות PNG, JPEG או WebP');
      return;
    }
    if (file.size > GUIDE_IMAGE_MAX_BYTES) {
      setError(`התמונה גדולה מדי. הגודל המרבי הוא ${MAX_MB}MB`);
      return;
    }

    setUploadingStep(step.id);
    setAnnouncement('מעלה תמונה');
    try {
      const uploaded = await client.admin.uploadGuideImage(exchange, file);
      // Re-read the step: it may have moved while the upload was in flight.
      setSteps((current) =>
        current.map((existing) =>
          existing.id === step.id
            ? { ...existing, blocks: [...existing.blocks, imageBlock(uploaded.id)] }
            : existing,
        ),
      );
      setAnnouncement(`התמונה נוספה לשלב ${index + 1}. יש להוסיף לה תיאור`);
    } catch (failure) {
      setAnnouncement('');
      setError(describeError(failure));
    } finally {
      setUploadingStep(null);
    }
  };

  const handleSave = async () => {
    const found = validateGuide(steps);
    setProblems(found);
    setError(null);
    setConflict(false);
    if (found.length > 0) return;

    setSaving(true);
    try {
      const saved = await client.admin.saveGuide(exchange, {
        expectedVersion: guide.version,
        steps,
      });
      onSaved(saved);
    } catch (failure) {
      setConflict(failure instanceof ApiError && failure.code === 'GUIDE_VERSION_CONFLICT');
      setError(describeError(failure));
    } finally {
      setSaving(false);
    }
  };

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
