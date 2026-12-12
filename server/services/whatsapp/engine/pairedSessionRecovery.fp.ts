/**
 * Pure FP helpers for diagnosing and scheduling recovery of PAIRED
 * WhatsApp sessions (saved on disk, not yet CONNECTED/READY).
 */

export type PairedStallState =
  | 'ONLINE'
  | 'HANDSHAKE_IN_PROGRESS'
  | 'STALLED_AFTER_PAIR'
  | 'UNPAIRED';

export interface PairedAccountSnapshot {
  clientId: string;
  isConnected: boolean;
  engineStatus?: string;
  sessionDirExists: boolean;
  elapsedSinceAuthMs?: number;
}

const HANDSHAKE_GRACE_MS = 120_000;

export function isEngineOnline(acc: Pick<PairedAccountSnapshot, 'isConnected' | 'engineStatus'>): boolean {
  return acc.isConnected || acc.engineStatus === 'CONNECTED' || acc.engineStatus === 'READY';
}

export function needsPairedReconnect(acc: PairedAccountSnapshot): boolean {
  if (isEngineOnline(acc)) return false;
  if (!acc.sessionDirExists) return false;
  return acc.engineStatus !== 'AUTHENTICATING' && acc.engineStatus !== 'QR_PENDING';
}

export function classifyPairedStall(acc: PairedAccountSnapshot): PairedStallState {
  if (isEngineOnline(acc)) return 'ONLINE';
  if (!acc.sessionDirExists) return 'UNPAIRED';
  if (
    acc.engineStatus === 'AUTHENTICATING' &&
    (acc.elapsedSinceAuthMs ?? 0) < HANDSHAKE_GRACE_MS
  ) {
    return 'HANDSHAKE_IN_PROGRESS';
  }
  return 'STALLED_AFTER_PAIR';
}

export function planPairedRecovery(
  accounts: readonly PairedAccountSnapshot[],
  maxBatchSize = 2
): string[] {
  const limit = Math.max(1, maxBatchSize);
  return accounts
    .filter(needsPairedReconnect)
    .slice(0, limit)
    .map((acc) => acc.clientId);
}
