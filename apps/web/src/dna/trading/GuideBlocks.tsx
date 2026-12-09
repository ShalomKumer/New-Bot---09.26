import { useState } from 'react';
import type { GuideBlock } from '@app/shared';

/**
 * One screenshot of a guide, no wider than a phone (the screenshots are of a phone app, and at the column's full width one filled more
 * than a screen) and still narrowing with a smaller column; when it cannot be loaded, the text says so instead of leaving a hole.
 */
const GuideImage = ({ src, alt }: { readonly src: string; readonly alt: string }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <p className="rounded-alert border border-line px-4 py-3 text-small text-muted">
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
      className="mx-auto w-full max-w-sm rounded-alert border border-line"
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
        <p key={block.id} className="whitespace-pre-wrap">
          {block.text}
        </p>
      ) : (
        <GuideImage key={block.id} src={imageUrl(block.imageId)} alt={block.alt} />
      ),
    )}
  </div>
);
