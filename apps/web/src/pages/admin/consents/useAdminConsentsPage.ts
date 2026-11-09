import { useEffect, useState } from 'react';
import type { AdminConsentsReport } from '../../../api/adminConsentsClient.js';
import { describeError } from '../../../api/messages.js';
import { useAdminConsentsClient } from '../../../contexts/AdminConsentsClientContext.js';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';

type Load =
  | {
      readonly state: 'loaded';
      readonly run: number;
      readonly report: AdminConsentsReport;
      readonly at: string;
    }
  | { readonly state: 'failed'; readonly run: number; readonly message: string };

/**
 * The consents report's state: asking for the report, asking again, and the answer that belongs
 * to the latest look.
 */
export const useAdminConsentsPage = () => {
  const client = useAdminConsentsClient();
  const announce = useAnnounce();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const [run, setRun] = useState(0);
  const [load, setLoad] = useState<Load | null>(null);

  useEffect(() => {
    let cancelled = false;
    client
      .getReport()
      .then((report) => {
        if (cancelled) return;
        setLoad({ state: 'loaded', run, report, at: new Date().toISOString() });
        announce(run === 0 ? 'הדוח נטען' : 'הדוח התעדכן');
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoad({ state: 'failed', run, message: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [client, run, announce, redirectOnUnverified]);

  // An answer for an earlier look is not shown while a newer one is out (the spinner is).
  const current = load !== null && load.run === run ? load : null;

  return { setRun, load, current };
};
