import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PlainText } from './PlainText.js';

describe('PlainText', () => {
  it('gives each line a direction of its own and never turns anything into a link', () => {
    const { container } = render(
      <PlainText text={'שלום\r\nmy address is a@example.com\n\nתודה'} />,
    );

    const lines = [...container.querySelectorAll('span')];
    expect(lines.map((line) => line.textContent)).toEqual([
      'שלום',
      'my address is a@example.com',
      '',
      'תודה',
    ]);
    expect(lines.every((line) => line.getAttribute('dir') === 'auto')).toBe(true);
    expect(container.querySelector('a')).toBeNull();
  });

  it('shows markup as the characters it is', () => {
    const { container } = render(<PlainText text={'<b>bold</b><img src=x onerror=alert(1)>'} />);

    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('<b>bold</b><img src=x onerror=alert(1)>');
  });
});
