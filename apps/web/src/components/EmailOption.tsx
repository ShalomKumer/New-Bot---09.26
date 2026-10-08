import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from './Button.js';

export interface EmailOptionProps {
  /** The form. It does not exist in the page until the user asks for it. */
  readonly children: ReactNode;
}

/**
 * The second way in, after Google: a quiet "המשך עם אימייל" that opens the email form in its place
 * when pressed. The first field of the form should carry `autoFocus` - the button the user pressed
 * is gone by then, and focus has to land on what replaced it.
 */
export const EmailOption = ({ children }: EmailOptionProps) => {
  const [open, setOpen] = useState(false);
  const contentId = useId();

  if (open) return <div id={contentId}>{children}</div>;

  return (
    <Button
      variant="secondary"
      aria-expanded={false}
      aria-controls={contentId}
      onClick={() => setOpen(true)}
      className="w-full"
    >
      המשך עם אימייל
    </Button>
  );
};
