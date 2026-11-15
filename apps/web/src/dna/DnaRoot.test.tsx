import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DnaRoot } from './DnaRoot.js';

describe('DnaRoot', () => {
  it('marks its subtree as the new look and renders what it is given', () => {
    render(
      <DnaRoot className="min-h-dvh" data-testid="root">
        <p>content</p>
      </DnaRoot>,
    );

    const root = screen.getByTestId('root');
    expect(root).toHaveAttribute('data-look', 'dna');
    expect(root).toHaveClass('min-h-dvh');
    expect(root).toContainElement(screen.getByText('content'));
  });

  it('cannot be turned into another look by a prop', () => {
    render(<DnaRoot data-look="old" data-testid="root" />);

    expect(screen.getByTestId('root')).toHaveAttribute('data-look', 'dna');
  });
});
