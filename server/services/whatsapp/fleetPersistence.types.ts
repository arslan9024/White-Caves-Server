/**
 * fleetPersistence.types.ts — Typed contracts for WhatsAppFleetPersistenceService
 * AEG-042 (<350 lines, 12-Way Wilkes types slice)
 */

import type {
  FleetPersistenceEventType,
  WhatsAppSessionStateValue,
} from './fleetPersistence.fp.js';

export interface FleetSessionRecord {
  id?: string;
  simId: string;
  sessionId: string;
  state: WhatsAppSessionStateValue | string;
  authDirPath: string;
  hostNodeId?: string | null;
  qrIssuedAt?: Date | null;
  pairedAt?: Date | null;
  lastHeartbeatAt?: Date | null;
  disconnectedAt?: Date | null;
  disconnectReason?: string | null;
  rateLimitedUntil?: Date | null;
  reconnectAttempts: number;
}

export interface HydratedFleetSession {
  readonly simId: string;
  readonly sessionId: string;
  readonly state: string;
  readonly authDirPath: string;
  readonly reconnectAttempts: number;
  readonly rateLimitedUntil: Date | null;
  readonly lastHeartbeatAt: Date | null;
  readonly pairedAt: Date | null;
  readonly disconnectedAt: Date | null;
  readonly disconnectReason: string | null;
}

export interface FleetPersistencePrismaLike {
  whatsAppFleetSession: {
    findFirst: (args: Record<string, unknown>) => Promise<FleetSessionRecord | null>;
    findUnique?: (args: Record<string, unknown>) => Promise<FleetSessionRecord | null>;
    findMany?: (args?: Record<string, unknown>) => Promise<FleetSessionRecord[]>;
    create: (args: Record<string, unknown>) => Promise<FleetSessionRecord>;
    update: (args: Record<string, unknown>) => Promise<FleetSessionRecord>;
  };
  whatsAppSessionEventLog: {
    create: (args: Record<string, unknown>) => Promise<unknown>;
    deleteMany: (args: Record<string, unknown>) => Promise<{ count: number }>;
  };
}

export interface RecordLifecycleEventParams {
  sessionId: string;
  simId: string;
  eventType: FleetPersistenceEventType;
  state?: string;
  authDirPath?: string;
  hostNodeId?: string;
  reason?: string;
  metadata?: Record<string, unknown>;
  rateLimitedUntil?: Date | null;
  reconnectAttempts?: number;
}

export interface RecordHeartbeatParams {
  sessionId: string;
  simId: string;
  state: string;
  authDirPath?: string;
  nowMs?: number;
}

export interface HeartbeatCacheEntry {
  state: string;
  lastHeartbeatAtMs: number | null;
}
