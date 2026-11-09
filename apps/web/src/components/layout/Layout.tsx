import { useEffect, useRef, type ReactNode } from 'react';
import { Footer } from './Footer.js';
import { Navbar } from './navbar/Navbar.js';

export interface LayoutProps {
  readonly title: string;
  /**
   * What the tab and the browser's history list say, when it must not be the heading: a greeting by name
   * would stay in the history of a shared device after the person signed out (iron rule S9).
   */
  readonly documentTitle?: string | undefined;
  readonly children: ReactNode;
  /** 'md' (default) fits one form; 'lg' gives a catalog or list room to breathe. */
  readonly maxWidth?: 'md' | 'lg';
}

const maxWidths: Record<'md' | 'lg', string> = {
  md: 'max-w-md',
  lg: 'max-w-3xl',
};

export const SITE_NAME = 'מסחר אוטומטי';

/** One column, one heading, one job per screen. */
export const Layout = ({ title, documentTitle, children, maxWidth = 'md' }: LayoutProps) => {
  const main = useRef<HTMLElement>(null);

  // The route changes without a page load, so the tab / history / screen-reader title follows the heading.
  useEffect(() => {
    const shown = documentTitle ?? title;
    document.title = shown === SITE_NAME ? SITE_NAME : `${shown} · ${SITE_NAME}`;
  }, [title, documentTitle]);

  return (
    <div className="flex min-h-dvh flex-col">
      {/* The first stop for a keyboard user, so the navigation bar is not walked on every page. It
          is invisible until it has focus. The router would read a bare `#content` link as a
          navigation of its own, so the click moves focus here instead. */}
      <a
        href="#content"
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-3 focus:z-20 focus:rounded-full focus:border focus:border-line focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        דלג לתוכן
      </a>
      <Navbar />
      {/* Focusable so the skip link has somewhere to land. */}
      <main
        ref={main}
        id="content"
        tabIndex={-1}
        className={`mx-auto flex w-full flex-1 flex-col gap-8 px-4 py-10 outline-none ${maxWidths[maxWidth]}`}
      >
        {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
        <h1 tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none">
          {title}
        </h1>
        {children}
      </main>
      <Footer />
    </div>
  );
};
