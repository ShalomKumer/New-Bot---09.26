import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { GuideBlock } from '@app/shared';
import { expectUnavailable } from '../../test/availability.js';
import { GuideBlockCard } from './GuideBlockCard.js';

const IMAGE: GuideBlock = {
  id: 'b2',
  type: 'image',
  imageId: 'a'.repeat(24),
  alt: 'מסך ההגדרות, בכתובת 63.180.152.222',
};
const PARAGRAPH: GuideBlock = { id: 'b1', type: 'paragraph', text: 'נכנסים להגדרות.' };

const renderCard = (
  block: GuideBlock,
  props: {
    busy?: boolean;
    full?: boolean;
    uploadingAfter?: boolean;
    onRemove?: () => void;
    onAddImage?: () => void;
  } = {},
) =>
  render(
    <ul role="list">
      <GuideBlockCard
        block={block}
        stepNumber={1}
        itemNumber={2}
        isFirst={false}
        isLast={false}
        imageUrl={(imageId) => `/api/guide-images/${imageId}`}
        busy={props.busy ?? false}
        full={props.full ?? false}
        fullReasonId="why-full"
        uploadingAfter={props.uploadingAfter ?? false}
        message={undefined}
        onChange={() => undefined}
        onMove={() => undefined}
        onRemove={props.onRemove ?? (() => undefined)}
        onAddImage={props.onAddImage ?? (() => undefined)}
      />
      <li id="why-full">בשלב יש כבר 20 פריטים</li>
    </ul>,
  );

describe('GuideBlockCard, a picture', () => {
  it('is deleted by a trash in the corner of the picture, and there is no word button for it any more', () => {
    renderCard(IMAGE);

    const picture = screen.getByRole('img', { name: IMAGE.alt }).parentElement as HTMLElement;
    expect(picture).toHaveClass('relative');
    expect(
      within(picture).getByRole('button', { name: 'מחיקת התמונה (פריט 2 בשלב 1)' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('הסרת התמונה')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /הסרת התמונה/ })).not.toBeInTheDocument();
  });

  it('deletes only that picture when the trash is pressed', async () => {
    const onRemove = vi.fn();
    renderCard(IMAGE, { onRemove });

    await userEvent.click(screen.getByRole('button', { name: 'מחיקת התמונה (פריט 2 בשלב 1)' }));

    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('holds the trash too while the editor is busy', () => {
    renderCard(IMAGE, { busy: true });

    expectUnavailable(screen.getByRole('button', { name: 'מחיקת התמונה (פריט 2 בשלב 1)' }));
  });

  it('keeps the move words beside it, and nothing else that deletes', () => {
    renderCard(IMAGE);

    expect(screen.getByRole('button', { name: 'הזזת פריט 2 בשלב 1 למעלה' })).toHaveTextContent(
      'למעלה',
    );
    expect(screen.getByRole('button', { name: 'הזזת פריט 2 בשלב 1 למטה' })).toHaveTextContent(
      'למטה',
    );
    expect(screen.getAllByRole('button', { name: /מחיקת/ })).toHaveLength(1);
  });

  it('writes the description in a box of two lines, so a long one such as an address is not cut off', () => {
    renderCard(IMAGE);

    const alt = screen.getByLabelText('תיאור התמונה, לקוראי מסך (פריט 2 בשלב 1)');
    expect(alt.tagName).toBe('TEXTAREA');
    expect(alt).toHaveAttribute('rows', '2');
    expect(alt).toHaveValue(IMAGE.alt);
  });

  it('makes the description read-only while busy, and still reachable', () => {
    renderCard(IMAGE, { busy: true });

    const alt = screen.getByLabelText('תיאור התמונה, לקוראי מסך (פריט 2 בשלב 1)');
    expect(alt).toHaveAttribute('readonly');
    expect(alt).toBeEnabled();
  });
});

describe.each([
  ['a picture', IMAGE],
  ['a paragraph', PARAGRAPH],
])('GuideBlockCard, the add-a-picture button of %s', (_name, block) => {
  const NAME = 'הוספת תמונה אחרי פריט 2 בשלב 1';

  it('is a word with a plus, beside the move words, and its name starts with what is seen on it', () => {
    renderCard(block);

    const button = screen.getByRole('button', { name: NAME });
    expect(button).toHaveTextContent('הוספת תמונה');
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    const words = [...(button.parentElement as HTMLElement).querySelectorAll('button')].map(
      (each) => each.textContent,
    );
    expect(words.slice(0, 3)).toEqual(['למעלה', 'למטה', 'הוספת תמונה']);
  });

  it('asks for the picker with the press, and is held while the editor is busy', async () => {
    const onAddImage = vi.fn();
    const { unmount } = renderCard(block, { onAddImage });

    await userEvent.click(screen.getByRole('button', { name: NAME }));
    expect(onAddImage).toHaveBeenCalledTimes(1);
    unmount();

    renderCard(block, { busy: true, onAddImage });
    expectUnavailable(screen.getByRole('button', { name: NAME }));
    await userEvent.click(screen.getByRole('button', { name: NAME }));
    expect(onAddImage).toHaveBeenCalledTimes(1);
  });

  it('says it is sending, and keeps its name, while a picture that follows this item is on its way', () => {
    renderCard(block, { uploadingAfter: true, busy: true });

    const button = screen.getByRole('button', { name: NAME });
    expect(button).toHaveTextContent('מעלה תמונה...');
    expectUnavailable(button);
  });

  it('is locked in a full step, with the reason tied to it', () => {
    renderCard(block, { full: true });

    const button = screen.getByRole('button', { name: NAME });
    expectUnavailable(button);
    expect(button).toHaveAccessibleDescription('בשלב יש כבר 20 פריטים');
  });

  it('is not tied to a reason when the step is not full', () => {
    renderCard(block);

    expect(screen.getByRole('button', { name: NAME })).not.toHaveAttribute('aria-describedby');
  });
});

describe('GuideBlockCard, a paragraph', () => {
  it('keeps the word that deletes it, and has no trash', () => {
    renderCard(PARAGRAPH);

    expect(screen.getByRole('button', { name: 'מחיקת הפסקה (פריט 2 בשלב 1)' })).toHaveTextContent(
      'מחיקת הפסקה',
    );
    expect(screen.queryByRole('button', { name: /מחיקת התמונה/ })).not.toBeInTheDocument();
  });
});
