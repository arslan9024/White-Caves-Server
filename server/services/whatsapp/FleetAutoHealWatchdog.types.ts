// FleetAutoHealWatchdog.types.ts — Types for FleetAutoHealWatchdog (12-Way AEG-042)

export interface WatchdogSimEntry {
  simId: string;
  role?: string;
  tier?: string;
  isPrimary?: boolean;
  status: string;
  underReview?: boolean;
  pairingCode?: string | null;
}

export interface VaultRollbackEvent {
  simId: string;
  rolledBackFrom: string[];
  restoredSnapshot: string | null;
  timestamp: string;
}

export interface WatchdogDeps {
  sessionsRoot: string;
  backupsRoot: string;
  getFleetEntries: () => WatchdogSimEntry[];
  reconnectSim: (simId: string, useBackup: boolean) => Promise<{ status: string; pairingCode?: string | null }>;
  teardownOffShiftSim?: (simId: string) => Promise<void>;
  probeSimHeartbeat?: (simId: string) => Promise<boolean>;
  onSimStaleHeartbeat?: (simId: string) => void;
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
