import { useState } from 'react';
import type { GuideBlock } from '@app/shared';

/** One screenshot of a guide; when it cannot be loaded, the text says so instead of leaving a hole. */
const GuideImage = ({ src, alt }: { readonly src: string; readonly alt: string }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <p className="rounded-xl border border-line px-4 py-3 text-sm text-ink-muted">
        לא ניתן לטעון את התמונה: {alt}
      </p>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="w-full rounded-xl border border-line"
    />
  );
};

export interface GuideBlocksProps {
  readonly blocks: readonly GuideBlock[];
  readonly imageUrl: (imageId: string) => string;
}

/**
 * One guide step's content. Text goes in as text, so markup an admin typed is shown, not run;
 * line breaks are kept. An image is only ever one the API served by its id.
 */
export const GuideBlocks = ({ blocks, imageUrl }: GuideBlocksProps) => (
  <div className="flex flex-col gap-4">
    {blocks.map((block) =>
      block.type === 'paragraph' ? (
        <p key={block.id} className="whitespace-pre-wrap leading-relaxed">
          {block.text}
        </p>
      ) : (
        <GuideImage key={block.id} src={imageUrl(block.imageId)} alt={block.alt} />
      ),
    )}
  </div>
);
