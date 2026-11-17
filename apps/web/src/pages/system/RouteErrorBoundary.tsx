import { Component, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { SomethingWentWrongPage } from './SomethingWentWrongPage.js';

interface BoundaryProps {
  readonly children: ReactNode;
  /** Changes with every navigation: a person who goes somewhere else leaves the failed page behind. */
  readonly locationKey: string;
}

interface BoundaryState {
  readonly failed: boolean;
  /** The location the page failed at (null until it is known), so that another location tries the page again. */
  readonly failedAt: string | null;
}

/**
 * Catches what a route throws while it renders. It keeps one bit - that something failed - and nothing of the error: no message, no stack,
 * not even in memory, so there is nothing to show, to log or to send anywhere (iron rule S4). A class, because React offers no hook for it.
 */
class Boundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false, failedAt: null };

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { failed: true };
  }

  /**
   * A navigation after a failure tries the page again: the next page may well work, and a crash is not a place to be stuck in. It is
   * settled while rendering, so the page that fails is rendered once and not twice (the first render, and a reset that finds it failed).
   */
  static getDerivedStateFromProps(
    props: BoundaryProps,
    state: BoundaryState,
  ): Partial<BoundaryState> | null {
    return state.failed && state.failedAt !== null && state.failedAt !== props.locationKey
      ? { failed: false, failedAt: null }
      : null;
  }

  /** Remembers where it failed. The error itself is not kept, and not looked at. */
  override componentDidCatch(): void {
    this.setState({ failedAt: this.props.locationKey });
  }

  override render(): ReactNode {
    return this.state.failed ? <SomethingWentWrongPage /> : this.props.children;
  }
}

/**
 * Puts "something went wrong" in place of a page that crashed, instead of the white screen React leaves, and tries again when the person
 * goes to another address (docs/design/system-pages.md, "What this branch leaves for later"). It sits below the providers and around
 * the routes only.
 */
export const RouteErrorBoundary = ({ children }: { readonly children: ReactNode }) => {
  const { key } = useLocation();
  return <Boundary locationKey={key}>{children}</Boundary>;
};
