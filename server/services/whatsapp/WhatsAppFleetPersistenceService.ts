/**
 * WhatsAppFleetPersistenceService.ts — Non-blocking OOP Prisma persistence adapter
 * for WhatsApp Fleet session hydration, lifecycle event logging, 60s heartbeat
 * deduplication, and 14-day TTL event log pruning.
 * AEG-042 (<350 lines) | AEG-046 (OOP adapter) | AEG-043-P (masked IDs & scrubbed metadata)
 */

import { prisma } from '../../database.js';
import { createLogger } from '../../utils/logger.js';
import {
  buildSessionLifecycleUpdate,
  computeEventLogCutoffDate,
  EVENT_LOG_RETENTION_DAYS,
  mapEngineStatusToSessionState,
  normalizeFleetSessionKeys,
  sanitizeEventPayload,
  shouldRecordHeartbeat,
  type FleetPersistenceEventType,
  type WhatsAppSessionStateValue,
} from './fleetPersistence.fp.js';

const log = createLogger('WhatsAppFleetPersistence');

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

interface HeartbeatCacheEntry {
  state: string;
  lastHeartbeatAtMs: number | null;
}

function isUniqueConstraintError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { code?: string }).code === 'P2002');
}

export class WhatsAppFleetPersistenceService {
  private readonly injectedClient: FleetPersistencePrismaLike | null | undefined;
  private readonly heartbeatCache = new Map<string, HeartbeatCacheEntry>();
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(prismaClient?: FleetPersistencePrismaLike | null) {
    this.injectedClient = prismaClient;
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(task, task);
    this.writeQueue = run.then(() => undefined, () => undefined);
    return run;
  }

  private getClient(): FleetPersistencePrismaLike | null {
    if (this.injectedClient !== undefined) return this.injectedClient;
    if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return null;
    const candidate = prisma as unknown as Partial<FleetPersistencePrismaLike> | undefined;
    if (!candidate?.whatsAppFleetSession || !candidate?.whatsAppSessionEventLog) return null;
    return candidate as FleetPersistencePrismaLike;
  }

  private async findSessionByKeys(
    client: FleetPersistencePrismaLike,
    sessionId: string,
    simId: string,
  ): Promise<FleetSessionRecord | null> {
    if (typeof client.whatsAppFleetSession.findFirst === 'function') {
      return client.whatsAppFleetSession.findFirst({ where: { OR: [{ sessionId }, { simId }] } });
    }
    if (typeof client.whatsAppFleetSession.findUnique === 'function') {
      return (
        (await client.whatsAppFleetSession.findUnique({ where: { sessionId } })) ??
        (await client.whatsAppFleetSession.findUnique({ where: { simId } }))
      );
    }
    return null;
  }

  private async upsertSessionSafe(
    client: FleetPersistencePrismaLike,
    keys: { simId: string; sessionId: string; authDirPath: string },
    updateData: Record<string, unknown>,
    createData: Record<string, unknown>,
  ): Promise<FleetSessionRecord> {
    return this.enqueueWrite(async () => {
      const cleanUpdate = { ...updateData };
      if (!keys.authDirPath) delete cleanUpdate.authDirPath;
      const applyUpdate = (rec: FleetSessionRecord) =>
        client.whatsAppFleetSession.update({
          where: rec.id ? { id: rec.id } : { sessionId: rec.sessionId },
          data: cleanUpdate,
        });

      const existing = await this.findSessionByKeys(client, keys.sessionId, keys.simId);
      if (existing) return applyUpdate(existing);

      try {
        return await client.whatsAppFleetSession.create({ data: createData });
      } catch (err) {
        if (!isUniqueConstraintError(err)) throw err;
        const raced = await this.findSessionByKeys(client, keys.sessionId, keys.simId);
        if (!raced) throw err;
        return applyUpdate(raced);
      }
    });
  }

  public async hydrateSessionMetadata(sessionId: string): Promise<HydratedFleetSession | null> {
    const client = this.getClient();
    if (!client) return null;
    try {
      const keys = normalizeFleetSessionKeys({ sessionId, simId: sessionId });
      const record = await this.findSessionByKeys(client, keys.sessionId, keys.simId);
      if (!record) return null;

      const cacheEntry: HeartbeatCacheEntry = {
        state: String(record.state),
        lastHeartbeatAtMs: record.lastHeartbeatAt ? new Date(record.lastHeartbeatAt).getTime() : null,
      };
      this.heartbeatCache.set(record.sessionId, cacheEntry);
      this.heartbeatCache.set(keys.sessionId, cacheEntry);

      return {
        simId: record.simId,
        sessionId: record.sessionId,
        state: String(record.state),
        authDirPath: record.authDirPath ?? '',
        reconnectAttempts: record.reconnectAttempts ?? 0,
        rateLimitedUntil: record.rateLimitedUntil ?? null,
        lastHeartbeatAt: record.lastHeartbeatAt ?? null,
        pairedAt: record.pairedAt ?? null,
        disconnectedAt: record.disconnectedAt ?? null,
        disconnectReason: record.disconnectReason ?? null,
      };
    } catch (err) {
      log.warn('Failed to hydrate WhatsApp fleet session metadata', {
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  public async listPersistedSessions(): Promise<HydratedFleetSession[]> {
    const client = this.getClient();
    if (!client || typeof client.whatsAppFleetSession.findMany !== 'function') return [];
    try {
      const records = await client.whatsAppFleetSession.findMany({});
      return records.map((record) => {
        const cacheEntry: HeartbeatCacheEntry = {
          state: String(record.state),
          lastHeartbeatAtMs: record.lastHeartbeatAt ? new Date(record.lastHeartbeatAt).getTime() : null,
        };
        this.heartbeatCache.set(record.sessionId, cacheEntry);
        return {
          simId: record.simId,
          sessionId: record.sessionId,
          state: String(record.state),
          authDirPath: record.authDirPath ?? '',
          reconnectAttempts: record.reconnectAttempts ?? 0,
          rateLimitedUntil: record.rateLimitedUntil ?? null,
          lastHeartbeatAt: record.lastHeartbeatAt ?? null,
          pairedAt: record.pairedAt ?? null,
          disconnectedAt: record.disconnectedAt ?? null,
          disconnectReason: record.disconnectReason ?? null,
        };
      });
    } catch (err) {
      log.warn('Failed to list persisted WhatsApp fleet sessions', {
        error: err instanceof Error ? err.message : String(err),
      });
      return [];
    }
  }

  public async recordLifecycleEvent(params: RecordLifecycleEventParams): Promise<void> {
    const client = this.getClient();
    if (!client) return;
    try {
      const targetState = params.state ? mapEngineStatusToSessionState(params.state) : undefined;
      const sanitized = sanitizeEventPayload({
        sessionId: params.sessionId,
        simId: params.simId,
        eventType: params.eventType,
        stateAfter: targetState ?? null,
        reason: params.reason,
        metadata: params.metadata,
        authDirPath: params.authDirPath,
      });

      const existing = await this.findSessionByKeys(client, sanitized.sessionId, sanitized.simId);
      const stateBefore = existing ? String(existing.state) : null;
      const stateAfter = targetState ?? (existing ? String(existing.state) : 'DISCONNECTED');
      const now = new Date();
      const updateData = buildSessionLifecycleUpdate({
        eventType: params.eventType,
        stateAfter,
        authDirPath: sanitized.authDirPath,
        hostNodeId: params.hostNodeId,
        reason: sanitized.reason,
        rateLimitedUntil: params.rateLimitedUntil,
        reconnectAttempts: params.reconnectAttempts,
        now,
      });
      const createData: Record<string, unknown> = {
        simId: sanitized.simId,
        sessionId: sanitized.sessionId,
        authDirPath: sanitized.authDirPath,
        reconnectAttempts: params.reconnectAttempts ?? 0,
        ...updateData,
      };

      const keys = { simId: sanitized.simId, sessionId: sanitized.sessionId, authDirPath: sanitized.authDirPath };
      const persisted = await this.upsertSessionSafe(client, keys, updateData, createData);

      await client.whatsAppSessionEventLog.create({
        data: {
          sessionId: persisted.sessionId,
          simId: persisted.simId,
          eventType: sanitized.eventType,
          stateBefore,
          stateAfter,
          reason: sanitized.reason,
          ...(sanitized.metadata ? { metadata: sanitized.metadata } : {}),
        },
      });

      const cacheEntry: HeartbeatCacheEntry = {
        state: stateAfter,
        lastHeartbeatAtMs:
          params.eventType === 'READY'
            ? now.getTime()
            : (this.heartbeatCache.get(persisted.sessionId)?.lastHeartbeatAtMs ?? null),
      };
      this.heartbeatCache.set(persisted.sessionId, cacheEntry);
      this.heartbeatCache.set(sanitized.sessionId, cacheEntry);
    } catch (err) {
      log.warn('Failed to persist WhatsApp fleet lifecycle event', {
        eventType: params.eventType,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  public async recordHeartbeat(params: RecordHeartbeatParams): Promise<boolean> {
    const client = this.getClient();
    if (!client) return false;
    try {
      const keys = normalizeFleetSessionKeys({
        sessionId: params.sessionId,
        simId: params.simId,
        authDirPath: params.authDirPath,
      });
      const nextState = mapEngineStatusToSessionState(params.state);
      const nowMs = params.nowMs ?? Date.now();
      const cached = this.heartbeatCache.get(keys.sessionId) ?? this.heartbeatCache.get(keys.simId);

      if (!shouldRecordHeartbeat({ prevState: cached?.state ?? null, nextState, lastHeartbeatAtMs: cached?.lastHeartbeatAtMs ?? null, nowMs })) {
        return false;
      }

      const existing = await this.findSessionByKeys(client, keys.sessionId, keys.simId);
      const prevState = existing ? String(existing.state) : (cached?.state ?? null);
      const stateChanged = prevState !== null && prevState !== nextState;
      const now = new Date(nowMs);

      this.heartbeatCache.set(keys.sessionId, { state: nextState, lastHeartbeatAtMs: nowMs });
      this.heartbeatCache.set(keys.simId, { state: nextState, lastHeartbeatAtMs: nowMs });

      const persisted = await this.upsertSessionSafe(
        client,
        keys,
        { state: nextState, lastHeartbeatAt: now, ...(keys.authDirPath ? { authDirPath: keys.authDirPath } : {}) },
        { simId: keys.simId, sessionId: keys.sessionId, state: nextState, authDirPath: keys.authDirPath, lastHeartbeatAt: now, reconnectAttempts: 0 },
      );

      this.heartbeatCache.set(persisted.sessionId, { state: nextState, lastHeartbeatAtMs: nowMs });

      if (stateChanged) {
        await client.whatsAppSessionEventLog.create({
          data: {
            sessionId: persisted.sessionId,
            simId: persisted.simId,
            eventType: 'HEARTBEAT_TRANSITION',
            stateBefore: prevState,
            stateAfter: nextState,
            reason: 'heartbeat_state_transition',
          },
        });
      }
      return true;
    } catch (err) {
      log.warn('Failed to record WhatsApp fleet heartbeat', {
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  }

  public async pruneOldEventLogs(
    now: Date = new Date(),
    retentionDays: number = EVENT_LOG_RETENTION_DAYS,
  ): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;
    try {
      const cutoff = computeEventLogCutoffDate(now, retentionDays);
      const result = await client.whatsAppSessionEventLog.deleteMany({
        where: { createdAt: { lt: cutoff } },
      });
      return result?.count ?? 0;
    } catch (err) {
      log.warn('Failed to prune expired WhatsApp fleet event logs', {
        error: err instanceof Error ? err.message : String(err),
      });
      return 0;
    }
  }
}

export const whatsAppFleetPersistenceService = new WhatsAppFleetPersistenceService();
