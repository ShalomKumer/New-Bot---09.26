import type { Logger } from '../../../platform/logger.js';
import { PING_EVERY_MS, PING_TIMEOUT_MS } from '../ops.constants.js';

export interface OutsidePingDependencies {
  /** The secret address of the outside service, or undefined when none is set. */
  readonly url: string | undefined;
  readonly logger: Logger;
  /** The clock; tests move it. */
  readonly now: () => Date;
  readonly fetchFn?: typeof fetch;
}

/**
 * The sign of life to a service outside the server (docs/deploy.md, "Monitoring"): while all is well it is asked once in
 * `PING_EVERY_MS`, and when the asking stops - the machine is down, or a problem is open - that service alerts by itself. It sends
 * nothing but the request. The address is a secret, so no log line carries it, nor an error's message, which could.
 */
export const createOutsidePing = ({
  url,
  logger,
  now,
  fetchFn = fetch,
}: OutsidePingDependencies): (() => Promise<void>) => {
  let sentAt: number | undefined;
  return async () => {
    if (url === undefined) return;
    const at = now().getTime();
    if (sentAt !== undefined && at - sentAt < PING_EVERY_MS) return;
    try {
      const response = await fetchFn(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(PING_TIMEOUT_MS),
      });
      if (!response.ok) {
        logger.warn({ status: response.status }, 'The outside monitor refused the sign of life');
        return;
      }
      sentAt = at;
    } catch (error) {
      logger.warn(
        { error: error instanceof Error ? error.name : 'unknown' },
        'The outside monitor could not be reached',
      );
    }
  };
};
