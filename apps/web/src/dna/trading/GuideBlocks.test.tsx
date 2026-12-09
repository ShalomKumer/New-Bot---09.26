import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { GuideBlock } from '@app/shared';
import { AnnouncerProvider } from '../../contexts/AnnouncerContext.js';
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

  it('shows a paragraph with no address as one block of text, with no button', () => {
    const { container } = renderBlocks();

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    const paragraph = container.querySelector('p');
    expect(paragraph).toHaveClass('whitespace-pre-wrap');
    expect(paragraph?.textContent).toBe('שורה ראשונה\nשורה שנייה');
  });

  describe('an address that stands alone on its line', () => {
    const ADDRESS = '63.180.152.222';
    const WITH_ADDRESS: readonly GuideBlock[] = [
      {
        id: 'p1',
        type: 'paragraph',
        text: `מקלידים את הכתובת של האתר:\n${ADDRESS}\nולוחצים:`,
      },
    ];
    const mockClipboard = (writeText: ReturnType<typeof vi.fn>) => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    };
    const renderWith = (blocks: readonly GuideBlock[]) =>
      render(
        <AnnouncerProvider>
          <GuideBlocks blocks={blocks} imageUrl={(imageId) => `/api/guide-images/${imageId}`} />
        </AnnouncerProvider>,
      );

    it('has a copy button beside it, named for the address, which still starts with the visible word', () => {
      renderWith(WITH_ADDRESS);

      const button = screen.getByRole('button', { name: `העתקה: הכתובת ${ADDRESS}` });
      expect(button).toHaveTextContent('העתקה');
      expect(screen.getAllByRole('button')).toHaveLength(1);
    });

    it('copies the address alone, and says so', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      mockClipboard(writeText);
      renderWith(WITH_ADDRESS);

      await userEvent.click(screen.getByRole('button', { name: `העתקה: הכתובת ${ADDRESS}` }));

      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText).toHaveBeenCalledWith(ADDRESS);
      expect(await screen.findByRole('button', { name: `הועתק: הכתובת ${ADDRESS}` })).toBeVisible();
    });

    it('shows the address left to right and the words around it as they were written', () => {
      const { container } = renderWith(WITH_ADDRESS);

      const shown = screen.getByText(ADDRESS);
      expect(shown).toHaveClass('num');
      expect(container).toHaveTextContent('מקלידים את הכתובת של האתר:');
      expect(container).toHaveTextContent('ולוחצים:');
    });

    it('has a button for each address of a paragraph', () => {
      renderWith([
        { id: 'p1', type: 'paragraph', text: 'א\n10.0.0.1\nב\n10.0.0.2' },
        { id: 'p2', type: 'paragraph', text: 'ג' },
      ]);

      expect(screen.getByRole('button', { name: 'העתקה: הכתובת 10.0.0.1' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'העתקה: הכתובת 10.0.0.2' })).toBeInTheDocument();
    });

    it('has no button for an address inside a sentence', () => {
      renderWith([{ id: 'p1', type: 'paragraph', text: `הכתובת ${ADDRESS} נמצאת כאן` }]);

      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('shows markup an admin typed as text, around an address too', () => {
      const { container } = renderWith([
        { id: 'p1', type: 'paragraph', text: `<b>x</b>\n${ADDRESS}\n<img src=x onerror=alert(1)>` },
      ]);

      expect(container.querySelector('b')).toBeNull();
      expect(container.querySelector('img')).toBeNull();
      expect(container).toHaveTextContent('<b>x</b>');
      expect(container).toHaveTextContent('<img src=x onerror=alert(1)>');
    });
  });
});
