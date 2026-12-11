import { gaussianDelay } from './anti-ban/index.js';
import type { WhatsAppEngineStatus } from './WhatsAppEngine.js';
import type { PoolAccountConfig } from './lindaPoolAccountsConfig.js';

export interface PoolAccountLiveStatus extends PoolAccountConfig {
  digits: string;
  engineStatus: WhatsAppEngineStatus;
  isConnected: boolean;
  isActive: boolean;
  qrAvailable: boolean;
  sessionDirExists: boolean;
  hourlySent: number;
  hourlyRemaining: number;
  messagesSent: number;
  messagesReceived: number;
  cooldownRemainingSeconds?: number;
  microBreakActive?: boolean;
  nextSendEtaSeconds?: number;
}

export const computeAntiBanDelayMs = (): number =>
  Math.min(240_000, Math.max(110_000, gaussianDelay(150_000, 30_000)));
