import { useEffect, useRef, useState } from 'react';
import { GUIDE_IMAGE_MAX_BYTES } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { Guide } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useLeaveGuard } from '../../hooks/useLeaveGuard.js';
import { BAD_IMAGE_TYPE, IMAGE_UPLOADING_NOTE, imageTooBig } from './guideContent.js';
import { validateGuide } from './guideProblems.js';
import { ACCEPTED_TYPES, MAX_MB } from './guideUpload.js';
import { useGuideDraft } from './useGuideDraft.js';

export interface GuideEditorProps {
  readonly exchange: ExchangeId;
  readonly guide: Guide;
  readonly onSaved: (guide: Guide) => void;
  /** Leaves the editor (the page's own cancel); a draft with changes is asked about by the guard before it goes. */
  readonly onCancel: () => void;
  /** Throw away this draft and show what is saved now (after someone else saved first). */
  readonly onReload: () => void;
}

/**
 * The editor of one exchange's guide: the draft (`useGuideDraft`), uploading a picture, saving, and what to say after each. What is wrong
 * with the draft is shown only after a save was refused for it, field by field and in the summary, and only for the fields that were refused
 * (a step or an item added afterwards is not scolded before it is written), and goes as each is fixed; a refused
 * save takes the focus to the summary, and a link of the summary takes it to its field. Leaving with changes that are not saved is held
 * (`asking`, `stay`, `leave`; `useLeaveGuard`).
 */
export const useGuideEditor = ({ exchange, guide, onSaved }: GuideEditorProps) => {
  const client = useBotsClient();
  const announce = useAnnounce();
  const { refreshUser } = useAuth();
  const draft = useGuideDraft(guide.steps);
  const { rootRef, steps, addImage } = draft;

  // The fields a refused save named: only these are marked, until the next refused save.
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
  // False once the page is gone: a save that was in flight when the person left must not pull them back out of where they went.
  const alive = useRef(true);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingStep, setUploadingStep] = useState<string | null>(null);
  const summaryRef = useRef<HTMLHeadingElement>(null);
  const [refusals, setRefusals] = useState(0);

  const busy = saving || uploadingStep !== null;
  const dirty = JSON.stringify(steps) !== JSON.stringify(guide.steps);
  const problems = validateGuide(steps).filter((problem) => refused.has(problem.field));
  // Leaving with changes that are not saved is asked about; a draft that was just saved goes without it.
  const guard = useLeaveGuard(dirty);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /**
   * A 401 on the editor's own calls: the session may have ended, which no other call of this page would find out. Asking who is signed in
   * lets the app forget a person whose sign-in is over (iron rule S9), and the draft goes with them.
   */
  const askIfSessionEnded = (failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 401) void refreshUser();
  };

  // A save that was refused takes the focus to the summary, once it is on the page.
  useEffect(() => {
    if (refusals > 0) summaryRef.current?.focus();
  }, [refusals]);

  /** The field of a link of the summary takes the focus (the router would read the link as a navigation of its own). */
  const jumpTo = (field: string) =>
    rootRef.current?.querySelector<HTMLElement>(`[data-guide-field="${field}"]`)?.focus();

  /** Sends a picture for a step after checking its type and size here; it joins the draft with no description. */
  const handleUpload = async (index: number, file: File | undefined) => {
    const step = steps[index];
    if (file === undefined || step === undefined) return;

    setError(null);
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError(BAD_IMAGE_TYPE);
      return;
    }
    if (file.size > GUIDE_IMAGE_MAX_BYTES) {
      setError(imageTooBig(MAX_MB));
      return;
    }

    setUploadingStep(step.id);
    announce(IMAGE_UPLOADING_NOTE);
    try {
      const uploaded = await client.admin.uploadGuideImage(exchange, file);
      addImage(step.id, uploaded.id, index + 1);
    } catch (failure) {
      setError(describeError(failure));
      askIfSessionEnded(failure);
    } finally {
      setUploadingStep(null);
    }
  };

  /** Saves the draft against the version it was opened at, or marks what is missing; a saved draft leaves without being asked. */
  const handleSave = async () => {
    if (busy) return;
    setError(null);
    setConflict(false);
    const found = validateGuide(steps);
    if (found.length > 0) {
      setRefused(new Set(found.map((problem) => problem.field)));
      setRefusals((count) => count + 1);
      return;
    }

    setSaving(true);
    try {
      const saved = await client.admin.saveGuide(exchange, {
        expectedVersion: guide.version,
        steps,
      });
      if (alive.current) guard.leaveFreely(() => onSaved(saved));
    } catch (failure) {
      setConflict(failure instanceof ApiError && failure.code === 'GUIDE_VERSION_CONFLICT');
      setError(describeError(failure));
      askIfSessionEnded(failure);
    } finally {
      setSaving(false);
    }
  };

  return {
    ...draft,
    client,
    summaryRef,
    problems,
    error,
    conflict,
    saving,
    uploadingStep,
    busy,
    dirty,
    jumpTo,
    handleUpload,
    handleSave,
    asking: guard.asking,
    stay: guard.stay,
    leave: guard.leave,
  };
};
