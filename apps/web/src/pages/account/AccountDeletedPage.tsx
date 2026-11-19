import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../../contexts/AuthContext.js';
import { CardPage } from '../../dna/shell/CardPage.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { SeriousNote } from '../../dna/ui/feedback/SeriousNote.js';

/**
 * Where a deleted account lands. Public: the account is gone, so there is nothing to sign in to. The page
 * that confirmed the deletion moves here first (its guard would send a visitor to sign in) and this one
 * ends the session in the browser - but only when it was arrived at that way, so opening the address by
 * hand shows the same words and changes nothing.
 */
export const AccountDeletedPage = () => {
  const { user, loading, forgetSession } = useAuth();
  const navigate = useNavigate();
  const arrivedFromDeletion =
    (useLocation().state as { deleted?: boolean } | null)?.deleted === true;
  const done = useRef(false);

  // Once: the entry of the history keeps its state, so without this a reload, the back button, or someone else
  // signing in while this page is open would end THEIR session as well. The state is spent after it is used.
  useEffect(() => {
    if (!arrivedFromDeletion || loading || done.current) return;
    done.current = true;
    if (user !== null) forgetSession();
    navigate('.', { replace: true, state: null });
  }, [arrivedFromDeletion, loading, user, forgetSession, navigate]);

  return (
    <CardPage title="החשבון נמחק">
      <Alert tone="success" silent>
        החשבון שלכם נמחק, יחד עם הבוטים ומפתחות ה-API ששמרנו עבורם. נשלח אליכם אימייל אישור.
      </Alert>
      <SeriousNote>
        <p>
          האתר לא סוגר פוזיציות ולא מבטל מפתחות בבורסה. אם נשארה פוזיציה פתוחה, כדאי לסגור אותה
          בבורסה ולמחוק שם את המפתח.
        </p>
      </SeriousNote>
      <Link to="/" className={buttonClassName('primary', 'w-full')}>
        לעמוד הראשי
      </Link>
    </CardPage>
  );
};
