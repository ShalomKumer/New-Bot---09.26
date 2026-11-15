import { useAuth } from '../../contexts/AuthContext.js';

/** Google's "G" in Google's own colours: the one place where colours that are not the site's are allowed (and it may not be changed). */
const GoogleLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="size-5 shrink-0">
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
 * Continue with Google: a link, not a button - the handshake is a full-page redirect to the API, which sends the browser on to Google
 * (docs/google-oauth.md). The first choice of the pages that show it. It is Google's own button, not ours: the colours, the 1 px edge
 * and the text follow Google's branding guidelines for the light and the dark theme (the fill, the edge and the text are tokens of
 * their own, `gsi-*`), the G is Google's and unchanged, and the spacing is Google's (12 px before the G, 10 after it, 12 after the
 * text). The wording is one Google recommends, in Hebrew. The label is in the site's own face (Rubik): Google's face is not ours to
 * host (iron rule C1). Never our orange, which the guidelines do not allow.
 */
export const GoogleButton = () => {
  const { googleSignInUrl } = useAuth();

  return (
    <a
      href={googleSignInUrl}
      className="press-motion inline-flex min-h-(--h-button) w-full items-center justify-center gap-2.5 rounded-full border border-gsi-line bg-gsi-fill px-3 text-field font-semibold text-gsi-text hover:border-gsi-text"
    >
      <GoogleLogo />
      המשך עם Google
    </a>
  );
};
