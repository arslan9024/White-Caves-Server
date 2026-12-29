/**
 * lindaPoolConnectionManager.types.ts — Contracts for LindaPoolConnectionManager (AEG-042 12-Way Types)
 */

import type { WhatsAppEngine, WhatsAppEngineStatus } from './WhatsAppEngine.js';
import type { PoolAccountConfig } from './lindaPoolAccountsConfig.js';

export type AccountFinder = (idOrPhone: string) => PoolAccountConfig | undefined;
export type EngineGetter = (account: PoolAccountConfig) => WhatsAppEngine;

export interface ResolvedAccountPaths {
  readonly phoneDigits: string;
  readonly sessionId: string;
  readonly sessionDir: string;
  readonly authRoot: string;
  readonly backupsRoot: string;
}

export interface AccountConnectSummary {
  readonly account: string;
  readonly phoneDigits: string;
  readonly displayName: string;
  readonly simTier: string;
  readonly status: WhatsAppEngineStatus;
  readonly isConnected: boolean;
  readonly qrAvailable: boolean;
}

export interface AccountQrResult {
  readonly phoneNumber: string;
  readonly simTier: string;
  readonly isConnected: boolean;
  readonly status: WhatsAppEngineStatus;
  readonly qrCode: string | null;
  readonly rawQr: string | null;
  readonly message?: string;
}
