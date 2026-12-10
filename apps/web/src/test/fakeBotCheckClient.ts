import { vi } from 'vitest';
import type { BotCheckClient } from '../api/botCheckClient.js';

export interface FakeBotCheckClient extends BotCheckClient {
  readonly siteKey: ReturnType<typeof vi.fn<BotCheckClient['siteKey']>>;
}

/** A client of a site whose check is OFF (no key), so no page test shows a widget or sends a proof unless it says otherwise. */
export const createFakeBotCheckClient = (siteKey: string | null = null): FakeBotCheckClient => ({
  siteKey: vi.fn<BotCheckClient['siteKey']>(() => Promise.resolve(siteKey)),
});
