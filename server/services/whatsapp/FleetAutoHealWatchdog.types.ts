// FleetAutoHealWatchdog.types.ts — Types for FleetAutoHealWatchdog (12-Way AEG-042)

export interface WatchdogSimEntry {
  phoneDigits: string;
  role?: string;
  tier?: string;
  isPrimary?: boolean;
  status: string;
  underReview?: boolean;
  pairingCode?: string | null;
  lastActivityAtMs?: number;
}

export interface VaultRollbackEvent {
  phoneDigits: string;
  rolledBackFrom: string[];
  restoredSnapshot: string | null;
  timestamp: string;
}

export interface WatchdogDeps {
  sessionsRoot: string;
  backupsRoot: string;
  getFleetEntries: () => WatchdogSimEntry[];
  reconnectSim: (phoneDigits: string, useBackup: boolean) => Promise<{ status: string; pairingCode?: string | null }>;
  teardownOffShiftSim?: (phoneDigits: string) => Promise<void>;
  hibernateIdleSim?: (phoneDigits: string, idleMs: number) => Promise<void>;
  probeSimHeartbeat?: (phoneDigits: string) => Promise<boolean>;
  onSimStaleHeartbeat?: (phoneDigits: string) => void;
  onVaultRollback?: (event: VaultRollbackEvent) => void;
  onLog?: (msg: string) => void;
}

export interface SimAttemptState {
  lastStatus: string;
  lastAttemptMs?: number;
  attemptCount: number;
  consecutiveProbeFailures?: number;
  dailyPairingCount: number;
  dailyResetDay: string;
  lastSnapshotAtMs?: number;
}

export interface RecoverMasterResult {
  found: boolean;
  phoneDigits?: string;
  status?: string;
  pairingCode?: string | null;
}
