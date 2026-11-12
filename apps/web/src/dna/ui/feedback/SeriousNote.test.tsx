import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SeriousNote } from './SeriousNote.js';

describe('SeriousNote (the serious zone, docs/design.md)', () => {
  it('is a note with its words shown whole, and a warning icon hidden from assistive technology', () => {
    const { container } = render(
      <SeriousNote>מסחר בקריפטו כרוך בסיכון להפסד כל הכסף.</SeriousNote>,
    );

    expect(screen.getByRole('note')).toHaveTextContent('מסחר בקריפטו כרוך בסיכון להפסד כל הכסף.');
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('is a 2 px edge in ink on the card: no colour of its own, no sticker, no tilt, no tape', () => {
    render(<SeriousNote>x</SeriousNote>);

    const note = screen.getByRole('note');
    expect(note).toHaveClass('border-2', 'border-ink', 'bg-surface', 'text-ink');
    expect(note.className).not.toMatch(
      /rotate|before:|bg-(butter|sky|paper)|border-(down|brand|cta|up)/,
    );
  });
});
