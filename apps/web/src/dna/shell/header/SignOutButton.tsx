import { useAuth } from '../../../contexts/AuthContext.js';

/**
 * The way out, for someone signed in. It only draws the button: the sign-out itself (`useSignOut`) lives in the header, so the one in
 * the bar and the one in the menu of a narrow screen are the same act with one state - a press while one is under way is ignored by
 * both. A sign-out the API could not end is told by the header and never shown as done: the account is still open in this browser
 * (iron rule S9). Not `disabled`: a button that goes disabled can drop the focus of the keyboard user who pressed it, so the
 * wait is `aria-disabled`. The caller gives the look and the place (`barButton` and `PLACE`, or `menuButtonRow`).
 */
export const SignOutButton = ({
  leaving,
  onSignOut,
  className,
}: {
  /** A sign-out is under way: the button says so and the press is ignored. */
  readonly leaving: boolean;
  readonly onSignOut: () => void;
  readonly className: string;
}) => {
  const { user } = useAuth();

  if (user === null) return null;

  return (
    <button
      type="button"
      onClick={onSignOut}
      aria-disabled={leaving || undefined}
      className={className}
    >
      התנתקות
    </button>
  );
};
