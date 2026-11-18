import { Navigate } from 'react-router';
import { useAuth } from '../../contexts/AuthContext.js';
import { SessionCheck } from '../system/SessionCheck.js';
import { ControlPanel } from './panel/ControlPanel.js';
import { VisitorHome } from './visitor/VisitorHome.js';

/**
 * The home page: the check of who is signed in (the loading screen of the system pages), the welcome for a visitor, the way to verify
 * for a person whose address is not verified yet, and the control panel for one who is. Which page a person gets is all this decides;
 * each page is its own folder (`visitor/`, `panel/`), and the page asks for its data and holds none of the markup of its pieces.
 */
export const HomePage = () => {
  const { user, loading } = useAuth();

  if (loading) return <SessionCheck />;

  if (user === null) return <VisitorHome />;

  // The site has no unverified-but-functional tier: send them to finish
  // verifying instead of showing a link on a page they cannot really use yet.
  if (!user.emailVerified) return <Navigate to="/verify-email" replace />;

  return (
    <ControlPanel displayName={user.displayName} documentsPending={user.legalPending.length > 0} />
  );
};
