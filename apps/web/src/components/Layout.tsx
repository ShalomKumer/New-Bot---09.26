import type { ReactNode } from 'react';
import { Footer } from './Footer.js';
import { Navbar } from './Navbar.js';

export interface LayoutProps {
  readonly title: string;
  readonly children: ReactNode;
  /** 'md' (default) fits one form; 'lg' gives a catalog or list room to breathe. */
  readonly maxWidth?: 'md' | 'lg';
}

const maxWidths: Record<'md' | 'lg', string> = {
  md: 'max-w-md',
  lg: 'max-w-3xl',
};

/** One column, one heading, one job per screen. */
export const Layout = ({ title, children, maxWidth = 'md' }: LayoutProps) => (
  <div className="flex min-h-dvh flex-col">
    <Navbar />
    <main className={`mx-auto flex w-full flex-1 flex-col gap-8 px-4 py-10 ${maxWidths[maxWidth]}`}>
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      {children}
    </main>
    <Footer />
  </div>
);
