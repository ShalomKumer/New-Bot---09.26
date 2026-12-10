import type { BotStatus, ExchangeId, GuideStep } from '@app/shared';
import type {
  CatalogBot,
  ChangeConnectionModeInput,
  AdminBot,
  CreateBotInput,
  UpdateBotInput,
  Connection,
  CreateConnectionInput,
  ReplaceConnectionKeyInput,
  CheckConnectionAccountInput,
  SwitchConnectionAccountInput,
  Guide,
  UploadedGuideImage,
  TimeframeList,
} from './types.js';

/** Everything the app asks of the API about strategies, the guides and the signed-in person's own bots. */
export interface BotsClient {
  // Catalog - any signed-in, verified user.
  listBots(): Promise<readonly CatalogBot[]>;
  getBot(id: string): Promise<CatalogBot>;

  // Admin bot management.
  admin: {
    listBots(): Promise<readonly AdminBot[]>;
    getBot(id: string): Promise<AdminBot>;
    createBot(input: CreateBotInput): Promise<{ bot: AdminBot; webhookSecret: string }>;
    updateBot(id: string, input: UpdateBotInput): Promise<AdminBot>;
    changeBotStatus(id: string, status: BotStatus): Promise<AdminBot>;
    rotateBotSecret(id: string): Promise<{ bot: AdminBot; webhookSecret: string }>;
    deleteBot(id: string): Promise<void>;
    saveGuide(
      exchange: ExchangeId,
      input: { readonly expectedVersion: number; readonly steps: readonly GuideStep[] },
    ): Promise<Guide>;
    uploadGuideImage(exchange: ExchangeId, file: Blob): Promise<UploadedGuideImage>;
    /** The time frames the select of a strategy offers: the saved list, or the default one. */
    getTimeframes(): Promise<TimeframeList>;
    /** Replaces the whole list; the answer is what is stored (sorted, longest first). */
    saveTimeframes(timeframes: readonly string[]): Promise<TimeframeList>;
  };

  // The sub-account connection guide, read by any signed-in user.
  getGuide(exchange: ExchangeId): Promise<Guide>;
  /** Where an uploaded guide screenshot is served from. */
  guideImageUrl(imageId: string): string;

  /** The exchanges on which the real market is open right now: the same answer for everyone, empty while the switch of the server is off. */
  realMoneyExchanges(): Promise<readonly ExchangeId[]>;

  // The caller's own bots. Each carries its exchange sub-account.
  listConnections(): Promise<readonly Connection[]>;
  getConnection(id: string): Promise<Connection>;
  createConnection(input: CreateConnectionInput): Promise<Connection>;
  replaceConnectionKey(id: string, input: ReplaceConnectionKeyInput): Promise<Connection>;
  /** Asks the exchange about a key for a new account. Saves nothing; rejects if it cannot be used. */
  checkConnectionAccount(id: string, input: CheckConnectionAccountInput): Promise<void>;
  /** Moves the bot to the new account in one request, the old account's keys gone with it. */
  switchConnectionAccount(id: string, input: SwitchConnectionAccountInput): Promise<Connection>;
  changeConnectionStatus(id: string, status: 'active' | 'paused'): Promise<Connection>;
  /** Changes how the bot trades. To automatic it asks for the password (and the code, with two-factor); the answer is the bot as it is now. */
  changeConnectionMode(id: string, input: ChangeConnectionModeInput): Promise<Connection>;
  deleteConnection(id: string): Promise<void>;
}
