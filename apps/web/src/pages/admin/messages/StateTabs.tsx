import { Link } from 'react-router';
import type { State } from './messageSearch.js';

const TABS = [
  ['open', 'פתוחות', '/admin/messages'],
  ['handled', 'שטופלו', '/admin/messages?state=handled'],
] as const;

/**
 * The two lists of the inbox: the open messages and the handled ones. They are two links to the same page with a different address (the
 * state lives in the address, so it can be linked to and walked back to), drawn as a group of buttons; the current one is `aria-current`
 * and also has the ink fill, so it is never colour alone.
 */
export const StateTabs = ({ showing }: { readonly showing: State }) => (
  <nav aria-label="סינון פניות" className="flex flex-wrap gap-2">
    {TABS.map(([state, label, to]) => (
      <Link
        key={state}
        to={to}
        aria-current={showing === state ? 'page' : undefined}
        className={`inline-flex min-h-11 items-center rounded-full border-[1.5px] px-[18px] text-label font-medium no-underline ${
          showing === state
            ? 'border-ink bg-ink text-bg'
            : 'border-line-strong text-ink hover:bg-surface-2'
        }`}
      >
        {label}
      </Link>
    ))}
  </nav>
);
