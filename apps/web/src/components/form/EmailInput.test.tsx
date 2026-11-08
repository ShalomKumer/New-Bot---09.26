import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { EmailInput } from './EmailInput.js';

const Harness = ({ initial = '' }: { initial?: string }) => {
  const [email, setEmail] = useState(initial);
  return (
    <form>
      <EmailInput
        label="אימייל"
        name="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        onAcceptSuggestion={setEmail}
      />
      <input aria-label="אחרי" />
    </form>
  );
};

const field = () => screen.getByLabelText('אימייל');

describe('EmailInput', () => {
  it('suggests nothing while the person is still typing', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), 'dana@gmial.com');
    expect(screen.queryByText(/התכוונתם/)).toBeNull();
  });

  it('suggests the address when the person leaves the field, and announces it politely', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), 'dana@gmial.com');
    await user.tab();

    const suggestion = await screen.findByText('dana@gmail.com');
    expect(suggestion.closest('[role="status"]')).not.toBeNull();
    expect(field()).toHaveAccessibleDescription(/dana@gmail.com/);
  });

  it('puts the suggested address in the field and gives the focus back to it', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), 'dana@gmial.com');
    await user.tab();
    await user.click(await screen.findByRole('button', { name: 'כן, להחליף' }));

    expect(field()).toHaveValue('dana@gmail.com');
    expect(field()).toHaveFocus();
    expect(screen.queryByText(/התכוונתם/)).toBeNull();
  });

  it('remembers "no, it is right" for that address and asks again for a different one', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), 'dana@gmial.com');
    await user.tab();
    await user.click(await screen.findByRole('button', { name: 'לא, הכתובת נכונה' }));
    expect(field()).toHaveValue('dana@gmial.com');
    expect(field()).toHaveFocus();

    await user.tab();
    expect(screen.queryByText(/התכוונתם/)).toBeNull();

    await user.clear(field());
    await user.type(field(), 'dana@hotmial.com');
    await user.tab();
    expect(await screen.findByText('dana@hotmail.com')).toBeInTheDocument();
  });

  it('drops the suggestion the moment the address is edited', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), 'dana@gmial.com');
    await user.tab();
    expect(await screen.findByText('dana@gmail.com')).toBeInTheDocument();

    await user.click(field());
    await user.type(field(), 'x');

    expect(screen.queryByText(/התכוונתם/)).toBeNull();
  });

  it('says nothing about an address that is fine, or one that is no provider’s', async () => {
    const user = userEvent.setup();
    render(<Harness initial="dana@gmail.com" />);
    await user.click(field());
    await user.tab();
    expect(screen.queryByText(/התכוונתם/)).toBeNull();

    await user.clear(field());
    await user.type(field(), 'dana@my-firm.io');
    await user.tab();
    expect(screen.queryByText(/התכוונתם/)).toBeNull();
  });

  it('keeps the address left-to-right inside the Hebrew sentence', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), 'dana@gmial.com');
    await user.tab();
    const suggestion = await screen.findByText('dana@gmail.com');
    expect(suggestion.tagName).toBe('BDI');
    expect(suggestion).toHaveAttribute('dir', 'ltr');
  });
});
