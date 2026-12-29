/**
 * fleetPersistence.types.ts — Typed contracts for WhatsAppFleetPersistenceService
 * AEG-042 (<350 lines, 12-Way Wilkes types slice)
 */

export type WhatsAppSessionStateValue =
  | 'INITIALIZING'
  | 'QR_PENDING'
  | 'AUTHENTICATED'
  | 'READY'
  | 'RATE_LIMITED'
  | 'DISCONNECTED'
  | 'AUTH_FAILURE';

export type FleetPersistenceEventType =
  | 'BOOT'
  | 'QR_ISSUED'
  | 'AUTHENTICATED'
  | 'READY'
  | 'RATE_LIMIT_DETECTED'
  | 'RATE_LIMIT_429'
  | 'DISCONNECTED'
  | 'DISCONNECT'
  | 'AUTH_FAILURE'
  | 'MANUAL_LOGOUT'
  | 'BACKUP_SYNCED'
  | 'VAULT_BACKUP'
  | 'HEARTBEAT_TRANSITION';

export interface NormalizedFleetSessionKeys {
  readonly phoneDigits: string | null;
  readonly sessionId: string;
  readonly authDirPath: string;
}

export interface SanitizedEventPayload {
  readonly sessionId: string;
  readonly phoneDigits: string | null;
  readonly authDirPath: string;
  readonly eventType: string;
  readonly stateBefore: string | null;
  readonly stateAfter: string | null;
  readonly reason: string | null;
  readonly metadata: Record<string, unknown> | null;
}

export interface FleetSessionRecord {
  id?: string;
  phoneDigits: string | null;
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
  readonly phoneDigits: string | null;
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
  phoneDigits?: string | null;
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
  phoneDigits?: string | null;
  state: string;
  authDirPath?: string;
  nowMs?: number;
}

export interface HeartbeatCacheEntry {
  state: string;
  lastHeartbeatAtMs: number | null;
}
