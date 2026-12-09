import { useRef, useState } from 'react';
import { GUIDE_IMAGE_MAX_BYTES } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { BAD_IMAGE_TYPE, IMAGE_UPLOADING_NOTE, imageTooBig } from './guideContent.js';
import { ACCEPTED_TYPES, MAX_MB } from './guideUpload.js';

/** Where a picture that is on its way will land: the step, and the item it follows (by id; `null` is the end of the step). */
export interface UploadTarget {
  readonly stepId: string;
  readonly afterBlockId: string | null;
}

/**
 * Sending one picture to the guide: its type and size are checked here before it leaves, and `uploading` says where it is going so the
 * right button can show "מעלה תמונה..." while the editor is held. It only sends; what the picture becomes (an item in the draft) is the
 * editor's, which gets the new image's id back. A failure goes to `onError` (and a 401 to `onSessionEnded`, iron rule S9).
 */
export const useGuideUpload = ({
  exchange,
  onError,
  onSessionEnded,
}: {
  readonly exchange: ExchangeId;
  readonly onError: (message: string | null) => void;
  readonly onSessionEnded: (failure: unknown) => void;
}) => {
  const client = useBotsClient();
  const announce = useAnnounce();
  const [uploading, setUploading] = useState<UploadTarget | null>(null);
  const inFlight = useRef(false);

  /** Sends the file; returns the id of the image the server made, or `null` when nothing was sent or it failed. */
  const upload = async (target: UploadTarget, file: File | undefined): Promise<string | null> => {
    if (file === undefined || inFlight.current) return null;

    onError(null);
    if (!ACCEPTED_TYPES.includes(file.type)) {
      onError(BAD_IMAGE_TYPE);
      return null;
    }
    if (file.size > GUIDE_IMAGE_MAX_BYTES) {
      onError(imageTooBig(MAX_MB));
      return null;
    }

    inFlight.current = true;
    setUploading(target);
    announce(IMAGE_UPLOADING_NOTE);
    try {
      const uploaded = await client.admin.uploadGuideImage(exchange, file);
      return uploaded.id;
    } catch (failure) {
      onError(describeError(failure));
      onSessionEnded(failure);
      return null;
    } finally {
      inFlight.current = false;
      setUploading(null);
    }
  };

  return { uploading, upload };
};
