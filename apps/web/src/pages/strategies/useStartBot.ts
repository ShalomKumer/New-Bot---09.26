import { useState } from 'react';
import { useNavigate } from 'react-router';
import { describeError } from '../../api/messages.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';

/** Connects one of the user's sub-accounts to a strategy and moves on to "בוטים". */
export const useStartBot = (botId: string) => {
  const client = useBotsClient();
  const navigate = useNavigate();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();

  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async (exchangeAccountId: string): Promise<void> => {
    setStarting(true);
    setError(null);
    try {
      await client.createConnection({ botId, exchangeAccountId });
      navigate('/bots');
    } catch (failure) {
      if (redirectOnUnverified(failure)) return;
      setError(describeError(failure));
    } finally {
      setStarting(false);
    }
  };

  return { start, starting, error };
};
