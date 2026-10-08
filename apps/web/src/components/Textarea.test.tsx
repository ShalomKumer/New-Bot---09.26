import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Textarea } from './Textarea.js';

describe('Textarea', () => {
  it('is a labelled multi-line field', async () => {
    const onChange = vi.fn();
    render(<Textarea label="תיאור מלא" value="" onChange={onChange} />);

    const field = screen.getByLabelText('תיאור מלא');
    expect(field.tagName).toBe('TEXTAREA');
    expect(field).not.toHaveAttribute('aria-invalid');

    await userEvent.type(field, 'a{Enter}b');
    expect(onChange).toHaveBeenCalled();
  });

  it('says what is wrong in the field description, and marks it invalid', () => {
    render(<Textarea label="תיאור מלא" error="התיאור ארוך מדי" hint="עד 5000 תווים" readOnly />);

    const field = screen.getByLabelText('תיאור מלא');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription('התיאור ארוך מדי');
  });

  it('shows the hint while there is no error', () => {
    render(<Textarea label="תיאור מלא" hint="עד 5000 תווים" readOnly />);

    expect(screen.getByLabelText('תיאור מלא')).toHaveAccessibleDescription('עד 5000 תווים');
  });

  it('passes a ref through, so a form can focus it', () => {
    let element: HTMLTextAreaElement | null = null;
    render(
      <Textarea
        label="תיאור מלא"
        readOnly
        ref={(node) => {
          element = node;
        }}
      />,
    );

    expect(element).toBe(screen.getByLabelText('תיאור מלא'));
  });
});
