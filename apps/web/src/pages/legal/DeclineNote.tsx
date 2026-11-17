import { useState } from 'react';
import { Link } from 'react-router';
import { SIGN_OUT_FAILED_MESSAGE, useSignOut } from '../../hooks/useSignOut.js';
import { inlineLinkClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';

/**
 * What a person who does not agree can do (docs/design/legal.md, round 3): a note of its own, because it is a real consequence, with
 * the way out inside it and the way to stop a bot that already runs. "אם אתם לא מסכימים, אפשר להתנתק" was a sentence with nowhere to
 * go. A sign-out that failed is said, never shown as done: the account is still open in this browser (iron rule S9).
 */
export const DeclineNote = () => {
  const [failed, setFailed] = useState(false);
  const { leaving, signOut } = useSignOut(setFailed);

  return (
    <>
      <Alert tone="info" silent>
        <p>
          אם אתם לא מסכימים, אפשר להתנתק. בוטים שכבר פועלים אצלכם אפשר לעצור או למחוק בעמוד{' '}
          <Link to="/bots" className={inlineLinkClassName}>
            בוטים
          </Link>
          .
        </p>
        <TextButton onClick={signOut} aria-disabled={leaving || undefined} className="-ms-2.5">
          התנתקות
        </TextButton>
      </Alert>
      {failed && <Alert tone="error">{SIGN_OUT_FAILED_MESSAGE}</Alert>}
    </>
  );
};
