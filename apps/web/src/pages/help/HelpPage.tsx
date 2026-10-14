import { Link } from 'react-router';
import { Alert } from '../../components/Alert.js';
import { buttonClassName } from '../../components/Button.js';
import { Layout } from '../../components/Layout.js';
import { HELP_GROUPS, HELP_NOTICE, type HelpItem } from '../../help/content.js';

const linkClass =
  'inline-flex min-h-6 items-center font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** One question: native disclosure, so it opens with Enter and Space and is found by the browser's own search. */
const Question = ({ item }: { readonly item: HelpItem }) => (
  <details className="group rounded-xl border border-line">
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-2.5 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
      <span>{item.question}</span>
      <span
        aria-hidden="true"
        className="text-ink-muted transition-transform group-open:rotate-180"
      >
        ⌄
      </span>
    </summary>
    <div className="flex flex-col gap-3 px-4 pb-4 leading-7">
      {item.answer.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      {item.links !== undefined && (
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          {item.links.map((link) => (
            <li key={link.to}>
              <Link to={link.to} className={linkClass}>
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  </details>
);

/** Questions and answers, open to everyone: the people who need them most are often the ones who cannot sign in. */
export const HelpPage = () => (
  <Layout title="עזרה" maxWidth="lg">
    {HELP_NOTICE !== null && <Alert tone="info">{HELP_NOTICE}</Alert>}

    {HELP_GROUPS.map((group) => (
      <section key={group.id} aria-labelledby={`help-${group.id}`} className="flex flex-col gap-3">
        <h2 id={`help-${group.id}`} className="text-xl font-semibold tracking-tight">
          {group.heading}
        </h2>
        <div className="flex flex-col gap-2">
          {group.items.map((item) => (
            <Question key={item.id} item={item} />
          ))}
        </div>
      </section>
    ))}

    <section
      aria-labelledby="help-contact"
      className="flex flex-col items-start gap-3 rounded-xl border border-line p-4"
    >
      <h2 id="help-contact" className="text-xl font-semibold tracking-tight">
        לא מצאתם תשובה?
      </h2>
      <p className="text-ink-muted">כתבו לנו, וננסה לעזור. גם מי שלא מצליח להיכנס יכול לכתוב.</p>
      <Link to="/contact" className={buttonClassName('primary')}>
        יצירת קשר
      </Link>
    </section>
  </Layout>
);
