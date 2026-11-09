import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Alert } from './Alert.js';

describe('Alert', () => {
  it('announces errors assertively', () => {
    render(<Alert tone="error">משהו השתבש</Alert>);

    expect(screen.getByRole('alert')).toHaveTextContent('משהו השתבש');
  });

  it('announces success and information politely', () => {
    render(
      <>
        <Alert tone="success">נשמר</Alert>
        <Alert tone="info">שים לב</Alert>
      </>,
    );

    const statuses = screen.getAllByRole('status');
    expect(statuses).toHaveLength(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('can be silent, for a page that already has a live region around it', () => {
    render(
      <>
        <Alert tone="success" silent>
          נשמר
        </Alert>
        <Alert tone="error" silent>
          נכשל
        </Alert>
      </>,
    );

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('נשמר')).toBeInTheDocument();
  });
});
