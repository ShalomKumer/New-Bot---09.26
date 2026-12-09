import { useState } from 'react';
import type { GuideBlock } from '@app/shared';
import { CopyButton } from '../ui/buttons/CopyButton.js';
import { splitAddresses } from './guideAddresses.js';

/**
 * One paragraph of a guide. A line that is only a network address (the one a person must type at the exchange) gets a copy button beside
 * it; every other line is text, with its line breaks. A paragraph with no such line is a single block of text, as before.
 */
const GuideParagraph = ({ text }: { readonly text: string }) => {
  const parts = splitAddresses(text);
  if (!parts.some((part) => part.kind === 'address')) {
    return <p className="whitespace-pre-wrap">{text}</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      {parts.map((part, index) =>
        part.kind === 'text' ? (
          <p key={`text-${index}`} className="whitespace-pre-wrap">
            {part.text}
          </p>
        ) : (
          <div key={`address-${index}`} className="flex flex-wrap items-center gap-3">
            <span className="num font-semibold">{part.value}</span>
            <CopyButton value={part.value} subject={`הכתובת ${part.value}`} />
          </div>
        ),
      )}
    </div>
  );
};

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
        <GuideParagraph key={block.id} text={block.text} />
      ) : (
        <GuideImage key={block.id} src={imageUrl(block.imageId)} alt={block.alt} />
      ),
    )}
  </div>
);
