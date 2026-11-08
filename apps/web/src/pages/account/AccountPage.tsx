import { useEffect, useRef, useState } from 'react';
import type { AccountSummary } from '../../api/authClient.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { Layout } from '../../components/layout/Layout.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { DeleteAccountSection } from './DeleteAccountSection.js';
import { PasswordSection } from './PasswordSection.js';
import { PersonalDataSection } from './PersonalDataSection.js';
import { ProfileSection } from './ProfileSection.js';
import { SessionsSection } from './SessionsSection.js';
import { TwoFactorSection } from './TwoFactorSection.js';

/** The signed-in user's own account: name, password, and the other devices signed in to it. */
export const AccountPage = () => {
  const { account } = useAuth();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  // The context hands out new functions whenever the user changes (a rename does): the load must
  // not run again because of that, only on the first render and on "try again".
  const load = useRef(account);
  useEffect(() => {
    load.current = account;
  });

  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load
      .current()
      .then((loaded) => {
        if (cancelled) return;
        setSummary(loaded);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoadError(describeError(error));
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, redirectOnUnverified]);

  return (
    <Layout title="החשבון שלי">
      {summary === null && loadError === null && <LoadingState />}

      {summary === null && loadError !== null && (
        <>
          <Alert tone="error">{loadError}</Alert>
          <Button
            variant="secondary"
            onClick={() => {
              setLoadError(null);
              setAttempt((current) => current + 1);
            }}
            className="w-full"
          >
            נסו שוב
          </Button>
        </>
      )}

      {summary !== null && (
        <>
          <ProfileSection
            hasPassword={summary.signIn.password}
            pendingEmail={summary.pendingEmail}
          />
          <PasswordSection hasPassword={summary.signIn.password} />
          <TwoFactorSection
            hasPassword={summary.signIn.password}
            backupCodesLeft={summary.backupCodesLeft}
          />
          <SessionsSection />
          <PersonalDataSection />
          <DeleteAccountSection />
        </>
      )}
    </Layout>
  );
};
