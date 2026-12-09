import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { GuideBlock } from '@app/shared';
import { GuideBlocks } from './GuideBlocks.js';

const ALT = 'מסך ההגדרות';
const BLOCKS: readonly GuideBlock[] = [
  { id: 'p1', type: 'paragraph', text: 'שורה ראשונה\nשורה שנייה' },
  { id: 'i1', type: 'image', imageId: 'a'.repeat(24), alt: ALT },
];

const renderBlocks = () =>
  render(<GuideBlocks blocks={BLOCKS} imageUrl={(imageId) => `/api/guide-images/${imageId}`} />);

describe('GuideBlocks', () => {
  it('shows a screenshot no wider than a phone, centred, and still narrowing on a small screen', () => {
    renderBlocks();

    // The screenshots are of a phone app. `max-w-sm` holds one to a phone's width; `w-full` stays beside it, because without it a
    // picture on a narrower screen would no longer shrink to its column.
    expect(screen.getByRole('img', { name: ALT })).toHaveClass('w-full', 'max-w-sm', 'mx-auto');
  });

  it('says what the picture was when it cannot be loaded', () => {
    renderBlocks();

    fireEvent.error(screen.getByRole('img', { name: ALT }));

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText(`לא ניתן לטעון את התמונה: ${ALT}`)).toBeInTheDocument();
  });
});
