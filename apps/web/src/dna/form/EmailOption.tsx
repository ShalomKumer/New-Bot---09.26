import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '../ui/buttons/Button.js';

export interface EmailOptionProps {
  /** The form. It does not exist in the page until the person asks for it. */
  readonly children: ReactNode;
  /** For a page that comes back to the form with what was typed: it is open from the start. */
  readonly defaultOpen?: boolean;
  /** Told when the person opens the form, so the page can make Or hop (a form opening). */
  readonly onOpen?: () => void;
}

/**
 * The second way in, after Google, on registration: an outline "המשך עם אימייל" that opens the email form in its place when pressed
 * (on sign-in the form is open from the start and this is not used). The first field of the form should carry `autoFocus` - the
 * button that was pressed is gone by then, and focus has to land on what replaced it.
 */
export const EmailOption = ({ children, defaultOpen = false, onOpen }: EmailOptionProps) => {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();

  if (open) return <div id={contentId}>{children}</div>;

  return (
    <Button
      variant="outline"
      aria-expanded={false}
      aria-controls={contentId}
      onClick={() => {
        setOpen(true);
        onOpen?.();
      }}
      className="w-full"
    >
      המשך עם אימייל
    </Button>
  );
};
