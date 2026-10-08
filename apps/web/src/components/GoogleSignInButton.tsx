import { useAuth } from '../contexts/AuthContext.js';

const GoogleLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[18px]">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.87c2.27-2.09 3.55-5.17 3.55-8.87z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.94-2.91l-3.87-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
    />
  </svg>
);

/**
 * A link, not a button: the handshake is a full-page redirect to the API,
 * which then sends the browser on to Google (see docs/google-oauth.md).
 *
 * The main action of the pages that show it: a solid pill in Google's own dark (on a light page) or
 * light (on a dark page) theme - never our accent, which Google's guidelines do not allow - with
 * the "G" on a white disc so it is never on the dark fill (docs/design.md).
 */
export const GoogleSignInButton = () => {
  const { googleSignInUrl } = useAuth();

  return (
    <a
      href={googleSignInUrl}
      className="inline-flex h-11 w-full items-center justify-center gap-3 rounded-full bg-google px-6 text-base font-medium tracking-tight text-on-google transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:opacity-80"
    >
      <span className="flex size-7 items-center justify-center rounded-full bg-google-mark">
        <GoogleLogo />
      </span>
      המשך עם Google
    </a>
  );
};

/** "or" between the password form and the Google option. */
export const OrDivider = () => (
  <div className="flex items-center gap-4 text-sm text-ink-muted">
    <span className="h-px flex-1 bg-line" />
    או
    <span className="h-px flex-1 bg-line" />
  </div>
);
