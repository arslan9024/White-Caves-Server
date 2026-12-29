/**
 * fleetBootOrchestrator.types.ts — Contracts for FleetBootOrchestratorService (AEG-042 12-Way Types)
 */

import type { FleetSimSortable } from './fleetLockHygieneIo.service.js';

export type FleetBootStage =
  | 'CLEANING_LOCKS'
  | 'RESTORING_VAULT'
  | 'RECONNECTING'
  | 'READY'
  | 'NEEDS_PAIRING';

export interface FleetBootSimEntry extends FleetSimSortable {
  phoneDigits: string;
  phoneNumber?: string;
  isActive?: boolean;
  underReview?: boolean;
  status?: string;
}

export interface FleetBootProgressEvent {
  phoneDigits: string;
  maskedPhone: string;
  stage: FleetBootStage;
  isPrimaryMaster: boolean;
  attempt: number;
  detail?: string;
  timestamp: string;
}

export interface FleetBootDependencies {
  authDir: string;
  backupDir: string;
  staggerDelayMs?: number;
  maxRetries?: number;
  enableWatchdog?: boolean;
  listActiveSims: () => Promise<FleetBootSimEntry[]>;
  connectSim: (sim: FleetBootSimEntry) => Promise<'READY' | 'NEEDS_PAIRING'>;
  emitSocketEvent?: (event: string, payload: unknown) => void;
  sleep?: (ms: number) => Promise<void>;
}
