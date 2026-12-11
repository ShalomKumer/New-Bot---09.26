import { useRef, type ReactNode } from 'react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { SiteFooter } from './footer/SiteFooter.js';
import { SiteHeader } from './header/SiteHeader.js';

/**
 * The page is at least one screen tall, so the foot always begins under the first screen, however short the page (the owner's decision of
 * 2026-12-11, frame "א" of the design canvas). The 4.1rem is the bar's own height (`SiteHeader`: 64 px and its 1 px line). The large unit - the
 * screen with the browser's bars drawn away - holds still while a phone's bars come and go, where the dynamic one would move the foot under the
 * thumb. It is a minimum on `main`, not a box around the bar and `main`: the bar is `sticky` and would let go of the page where that box ends.
 */
const FIRST_SCREEN = 'min-h-[calc(100lvh-4.1rem)]';

export interface PageShellProps {
  /** What the tab, the history and a screen reader say; the page's own heading is its business. */
  readonly title: string;
  /**
   * What the tab and the history say, when it must not be the heading: a greeting by name would stay in the history of a shared
   * device after the person signed out (iron rule S9).
   */
  readonly documentTitle?: string | undefined;
  /** The bar at the top, when the page brings its own (the visitor's home page); every other page wears the shell's `SiteHeader`. */
  readonly bar?: ReactNode;
  readonly children: ReactNode;
}

/**
 * The frame of every page: a skip link, the bar, the one `main`, and the foot. The page puts its
 * heading inside `main` (the skip link and `RouteFocus` land on `main h1`).
 */
export const PageShell = ({ title, documentTitle, bar, children }: PageShellProps) => {
  const main = useRef<HTMLElement>(null);
  useDocumentTitle(title, documentTitle);

  return (
    <div className="flex min-h-dvh flex-col">
      {/* The first stop for a keyboard user, so the bar is not walked on every page. The router would read a bare `#content` link
          as a navigation of its own, so the click moves focus here instead. */}
      <a
        href="#content"
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-3 focus:z-20 focus:rounded-full focus:border-[1.5px] focus:border-line-strong focus:bg-surface focus:px-5 focus:py-3 focus:text-label focus:font-semibold focus:text-ink"
      >
        דלג לתוכן
      </a>
      {bar ?? <SiteHeader />}
      {/* Focusable so the skip link has somewhere to land. */}
      <main
        ref={main}
        id="content"
        tabIndex={-1}
        className={`mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-(--sp-section) outline-none ${FIRST_SCREEN}`}
      >
        {children}
      </main>
      <SiteFooter />
    </div>
  );
};
