import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CodesGrid } from './CodesGrid.js';
import { QrCode } from './QrCode.js';

describe('CodesGrid (the DNA)', () => {
  const codes = ['abcd-1234', 'efgh-5678', 'ijkl-9012'];

  it('is a list named by its heading, with a row for each code, in a monospace face', () => {
    render(
      <>
        <h3 id="codes-heading">קודי הגיבוי שלכם</h3>
        <CodesGrid codes={codes} labelledBy="codes-heading" />
      </>,
    );

    const list = screen.getByRole('list', { name: 'קודי הגיבוי שלכם' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(codes);
    expect(list.className).toContain('font-mono');
  });

  it('reads left to right whatever way the page reads, so a code is read as it is', () => {
    render(<CodesGrid codes={codes} labelledBy="x" />);

    expect(screen.getByRole('list')).toHaveAttribute('dir', 'ltr');
  });
});

describe('QrCode (the DNA)', () => {
  it('is a picture with a name for a screen reader, black on white in whatever theme the page has', () => {
    const { container } = render(
      <QrCode
        value="otpauth://totp/Automatic%20Trading:dana@example.com?secret=ABC"
        title="קוד QR להוספת החשבון"
      />,
    );

    expect(screen.getByRole('img', { name: 'קוד QR להוספת החשבון' })).toBeInTheDocument();
    const svg = container.querySelector('svg');
    expect(svg?.innerHTML).toContain('#FFFFFF');
    expect(svg?.innerHTML).toContain('#000000');
  });
});
