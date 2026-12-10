/**
 * The entry of the bots client: its types are in `bots/types.ts`, the contract in `bots/contract.ts` and the
 * client itself in `bots/createBotsClient.ts`. This file only re-exports them, so the pages and the tests keep
 * their import path.
 */
export type {
  CatalogBot,
  AdminBot,
  CreateBotInput,
  UpdateBotInput,
  ConnectionBot,
  ConnectionAccount,
  Connection,
  CreateConnectionInput,
  RealMoneyProofInput,
  ChangeConnectionModeInput,
  ReplaceConnectionKeyInput,
  CheckConnectionAccountInput,
  SwitchConnectionAccountInput,
  Guide,
  UploadedGuideImage,
  TimeframeList,
} from './bots/types.js';
export type { BotsClient } from './bots/contract.js';
export { createBotsClient } from './bots/createBotsClient.js';
export type { BotsClientOptions } from './bots/createBotsClient.js';
