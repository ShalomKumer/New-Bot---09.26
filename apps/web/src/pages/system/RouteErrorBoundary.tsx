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
}

/**
 * Catches what a route throws while it renders. It keeps one bit - that something failed - and nothing of the error: no message, no stack,
 * not even in memory, so there is nothing to show, to log or to send anywhere (iron rule S4). A class, because React offers no hook for it.
 */
class Boundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  /** A navigation after a failure tries the page again: the next page may well work, and a crash is not a place to be stuck in. */
  override componentDidUpdate(previous: BoundaryProps): void {
    if (this.state.failed && previous.locationKey !== this.props.locationKey) {
      this.setState({ failed: false });
    }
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
