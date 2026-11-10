import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import type { AdminUserDetail } from '../../../api/adminUsersClient.js';
import { ApiError } from '../../../api/http.js';
import { ADMIN_USER_NOT_FOUND_MESSAGE, describeError } from '../../../api/messages.js';
import { useAdminUsersClient } from '../../../contexts/AdminUsersClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';

type Load =
  | { readonly state: 'loaded'; readonly id: string; readonly detail: AdminUserDetail }
  | { readonly state: 'failed'; readonly id: string; readonly message: string };

/**
 * The loading of one person for the operator: the answer for the person in the address, or why
 * there is none.
 */
export const useAdminUserPage = () => {
  const client = useAdminUsersClient();
  const { id = '' } = useParams();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const [load, setLoad] = useState<Load | null>(null);

  useEffect(() => {
    let cancelled = false;
    client
      .getUser(id)
      .then((detail) => {
        if (!cancelled) setLoad({ state: 'loaded', id, detail });
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoad({
          state: 'failed',
          id,
          message:
            error instanceof ApiError && error.status === 404
              ? ADMIN_USER_NOT_FOUND_MESSAGE
              : describeError(error),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [client, id, redirectOnUnverified]);

  // An answer for another person (the address changed under us) is not shown for this one.
  const current = load !== null && load.id === id ? load : null;

  return { current };
};
