import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BreakableText } from './BreakableText.js';

const renderInto = (text: string) => {
  const { container } = render(
    <p>
      <BreakableText>{text}</BreakableText>
    </p>,
  );
  return container.querySelector('p') as HTMLElement;
};

describe('BreakableText', () => {
  it('offers one place to break an address, right after the @, and none inside the domain', () => {
    const paragraph = renderInto('mast5779770@gmail.com');

    const breaks = paragraph.querySelectorAll('wbr');
    expect(breaks).toHaveLength(1);
    expect(breaks[0]?.previousSibling?.textContent).toBe('mast5779770@');
    expect(breaks[0]?.nextSibling?.textContent).toBe('gmail.com');
  });

  it('leaves the text exactly as it was: what is read and what is copied has no extra character', () => {
    const paragraph = renderInto('dana@example.co.il');

    expect(paragraph.textContent).toBe('dana@example.co.il');
  });

  it('adds nothing to a text with no @, such as an id', () => {
    const paragraph = renderInto('6ad0cd5bc7370b0c3254b45a');

    expect(paragraph.querySelectorAll('wbr')).toHaveLength(0);
    expect(paragraph.textContent).toBe('6ad0cd5bc7370b0c3254b45a');
  });

  it('breaks only after the first @ of a text that has two', () => {
    const paragraph = renderInto('a@b@c.com');

    expect(paragraph.querySelectorAll('wbr')).toHaveLength(1);
    expect(paragraph.textContent).toBe('a@b@c.com');
  });
});
