import { Link, Navigate } from 'react-router';
import { Alert } from '../../components/ui/Alert.js';
import { buttonClassName } from '../../components/ui/Button.js';
import { Layout } from '../../components/layout/Layout.js';
import { LEGAL_PATHS } from '../../lib/legalPaths.js';
import { SITE_NAME } from '../../lib/site.js';
import { inlineLinkClassName } from '../../components/ui/links.js';
import { SessionCheck } from '../../components/auth/guards.js';
import { useAuth } from '../../contexts/AuthContext.js';
import {
  HOME_FACTS,
  HOME_HEADINGS,
  HOME_HELP_LINKS,
  HOME_HELP_TEXT,
  HOME_LEAD,
  HOME_NOTICE,
  HOME_PENDING_LINK,
  HOME_PENDING_NOTICE,
  HOME_RISK_LINK,
  HOME_STEPS,
} from '../../home/content.js';
import { RISK } from '../../legal/risk.js';

const H2 = 'text-xl font-semibold tracking-tight';

/** The notice that the service is still being built; nothing when there is none. */
const Notice = () => (HOME_NOTICE === null ? null : <Alert tone="info">{HOME_NOTICE}</Alert>);

/** What the service is, how it starts, the risk next to the way in - for whoever is not signed in. */
const Welcome = () => (
  <>
    <Notice />
    <p className="text-lg text-ink-muted">{HOME_LEAD}</p>
    <div className="flex flex-col gap-3 sm:max-w-md sm:flex-row">
      <Link to="/register" className={buttonClassName('primary', 'flex-1')}>
        הרשמה
      </Link>
      <Link to="/login" className={buttonClassName('secondary', 'flex-1')}>
        התחברות
      </Link>
    </div>

    {/* The risk sits beside the way in, in the disclosure's own words (one source), not behind a link. It is bordered, not
        filled: the accent of its link is 4.31:1 on `surface-secondary` (`docs/design.md`), under AA. */}
    <section
      aria-labelledby="home-risk"
      className="flex flex-col gap-3 rounded-xl border border-line-strong p-4"
    >
      <h2 id="home-risk" className={H2}>
        {HOME_HEADINGS.risk}
      </h2>
      <p className="leading-7">{RISK.summary}</p>
      {/* A direct child of a flex column is stretched: `self-start` keeps the pressable area to the words. */}
      <Link to={LEGAL_PATHS.risk} className={`${inlineLinkClassName} self-start`}>
        {HOME_RISK_LINK}
      </Link>
    </section>

    <section aria-labelledby="home-how" className="flex flex-col gap-3">
      <h2 id="home-how" className={H2}>
        {HOME_HEADINGS.how}
      </h2>
      {/* Tailwind's reset removes the markers, and with them the list for Safari's screen reader: the role puts it back. */}
      <ol role="list" className="flex flex-col gap-3">
        {HOME_STEPS.map((step, index) => (
          <li key={step.id} className="flex items-start gap-4 rounded-xl border border-line p-4">
            {/* Plain text, not a list marker: the list has none, so this is the only number a reader meets. */}
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-secondary font-semibold">
              {index + 1}
            </span>
            <div className="flex flex-col gap-1">
              <h3 className="font-medium">{step.title}</h3>
              <p className="leading-7 text-ink-muted">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>

    <section aria-labelledby="home-facts" className="flex flex-col gap-3">
      <h2 id="home-facts" className={H2}>
        {HOME_HEADINGS.facts}
      </h2>
      <ul role="list" className="grid gap-3 sm:grid-cols-2">
        {HOME_FACTS.map((fact) => (
          <li key={fact.id} className="flex flex-col gap-1 rounded-xl border border-line p-4">
            <h3 className="font-medium">{fact.title}</h3>
            <p className="leading-7 text-ink-muted">{fact.text}</p>
          </li>
        ))}
      </ul>
    </section>

    <section aria-labelledby="home-help" className="flex flex-col gap-3">
      <h2 id="home-help" className={H2}>
        {HOME_HEADINGS.help}
      </h2>
      <p className="leading-7">{HOME_HELP_TEXT}</p>
      <ul role="list" className="flex flex-wrap gap-x-5 gap-y-1">
        <li>
          <Link to="/help" className={inlineLinkClassName}>
            {HOME_HELP_LINKS.help}
          </Link>
        </li>
        <li>
          <Link to="/contact" className={inlineLinkClassName}>
            {HOME_HELP_LINKS.contact}
          </Link>
        </li>
      </ul>
    </section>
  </>
);

/**
 * Signed in and verified. The documents waiting to be accepted close the strategies (`RequireVerified`) and leave the
 * bots open, so that whoever declines can still stop one - the same two doors as the gate itself.
 */
const SignedInHome = ({
  displayName,
  documentsPending,
}: {
  readonly displayName: string;
  readonly documentsPending: boolean;
}) => (
  <Layout title={`שלום, ${displayName}`} documentTitle={SITE_NAME}>
    <Notice />
    {documentsPending ? (
      <Alert tone="info">{HOME_PENDING_NOTICE}</Alert>
    ) : (
      <p className="text-ink-muted">החשבון מוכן. בחרו אסטרטגיה וחברו תת-חשבון בבורסה כדי להתחיל.</p>
    )}
    <div className="flex flex-col gap-3 sm:flex-row">
      {documentsPending ? (
        <Link to="/legal/accept" className={buttonClassName('primary', 'flex-1')}>
          {HOME_PENDING_LINK}
        </Link>
      ) : (
        <Link to="/strategies" className={buttonClassName('primary', 'flex-1')}>
          לאסטרטגיות
        </Link>
      )}
      <Link to="/bots" className={buttonClassName('secondary', 'flex-1')}>
        הבוטים שלי
      </Link>
    </div>
  </Layout>
);

/** The home page: the welcome for a visitor, the signed-in home for a person with a verified address, and the way to verify it for one without. */
export const HomePage = () => {
  const { user, loading } = useAuth();

  if (loading) return <SessionCheck />;

  if (user === null) {
    return (
      <Layout title={SITE_NAME} maxWidth="lg">
        <Welcome />
      </Layout>
    );
  }

  // The site has no unverified-but-functional tier: send them to finish
  // verifying instead of showing a link on a page they cannot really use yet.
  if (!user.emailVerified) return <Navigate to="/verify-email" replace />;

  return (
    <SignedInHome displayName={user.displayName} documentsPending={user.legalPending.length > 0} />
  );
};
