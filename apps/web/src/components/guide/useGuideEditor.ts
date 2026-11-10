import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { GUIDE_IMAGE_MAX_BYTES } from '@app/shared';
import type { ExchangeId, GuideBlock, GuideStep } from '@app/shared';
import type { Guide } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useFocusOnMount } from '../../hooks/useFocusOnMount.js';
import { imageBlock, replaceAt, validateGuide } from './guideDraft.js';
import { ACCEPTED_TYPES, MAX_MB } from './guideUpload.js';

export interface GuideEditorProps {
  readonly exchange: ExchangeId;
  readonly guide: Guide;
  readonly onSaved: (guide: Guide) => void;
  readonly onCancel: () => void;
  /** Throw away this draft and show what is saved now (after someone else saved first). */
  readonly onReload: () => void;
}

/**
 * The draft of one exchange's guide: its steps, the changes to them, uploading a picture and
 * saving, with what to say after each.
 */
export const useGuideEditor = ({
  exchange,
  guide,
  onSaved,
  onCancel,
  onReload,
}: GuideEditorProps) => {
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

  return {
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
  };
};
