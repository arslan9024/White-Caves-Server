import { describe, expect, it, vi } from 'vitest';
import {
  computeEventLogCutoffDate,
  CONTROL_SESSION_ID,
  EVENT_LOG_RETENTION_DAYS,
  HEARTBEAT_DEDUP_WINDOW_MS,
  mapEngineStatusToSessionState,
  maskPhoneE164,
  maskPhoneMentionsInText,
  normalizeFleetSessionKeys,
  sanitizeEventPayload,
  scrubSensitiveMetadata,
  shouldRecordHeartbeat,
} from './fleetPersistence.fp.js';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
import {
  WhatsAppFleetPersistenceService,
  type FleetPersistencePrismaLike,
  type FleetSessionRecord,
} from './WhatsAppFleetPersistenceService.js';

const SECONDARY_PHONE_DIGITS = '971503869886';
const SECONDARY_SESSION_ID = `session-${SECONDARY_PHONE_DIGITS}`;

describe('fleetPersistence.fp (pure FP & AEG-043-P)', () => {
  it('maskPhoneE164 masks E.164, JIDs, short inputs, and nullish values safely', () => {
    expect(maskPhoneE164('+971505760056')).toBe('***0056');
    expect(maskPhoneE164('971505760056@c.us')).toBe('***0056');
    expect(maskPhoneE164('971521234567@s.whatsapp.net')).toBe('***4567');
    expect(maskPhoneE164('123')).toBe('***0000');
    expect(maskPhoneE164('')).toBe('***0000');
    expect(maskPhoneE164(null)).toBe('***0000');
    expect(maskPhoneE164(undefined)).toBe('***0000');
  });

  it('maskPhoneMentionsInText masks phones/JIDs while preserving SHA-256 digests and UUIDs', () => {
    const sha256 = 'a'.repeat(64);
    const md5 = 'b1c2d3e4f5a60718293a4b5c6d7e8f90';
    const uuid = '123e4567-e89b-12d3-a456-426614174000';
    const input = `Disconnected +971505760056 (jid 971529876543@c.us) sha=${sha256} md5=${md5} req=${uuid} at 2026-12-20T06:00:00Z`;

    const masked = maskPhoneMentionsInText(input);
    expect(masked).toContain('***0056');
    expect(masked).toContain('***6543');
    expect(masked).not.toContain(FLEET_MASTER_PHONE_DIGITS);
    expect(masked).not.toContain('971529876543');
    expect(masked).toContain(sha256);
    expect(masked).toContain(md5);
    expect(masked).toContain(uuid);
    expect(masked).toContain('2026-12-20T06:00:00Z');
  });

  it('scrubSensitiveMetadata strips secrets case-insensitively, masks phones, and preserves canonical keys/digests', () => {
    const sha256 = '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';
    const payload: Record<string, unknown> = {
      token: 'jwt-secret-1',
      ACCESS_TOKEN: 'jwt-secret-2',
      clientSecret: 'super-secret',
      Password: 'raw-password',
      apiKey: 'ak-123',
      Authorization: 'Bearer xyz',
      cookie: 'sid=123',
      privateKey: 'pem-key',
      phone: '+971505760056',
      msisdn: '971521112222',
      jid: '971553334444@c.us',
      sha256,
      snapshotSha256: sha256,
      createdAt: '2026-12-20T06:00:00.000Z',
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      sessionId: FLEET_MASTER_DISK_SESSION_ID,
      detail: 'Call failed for +971509998888',
      nested: {
        refreshToken: 'rt-999',
        from: '971507776666@s.whatsapp.net',
        updatedAt: '2026-12-20T06:01:00.000Z',
      },
      events: [{ passwordHash: 'strip-me', to: '+971504443333' }],
    };
    payload.self = payload;

    const scrubbed = scrubSensitiveMetadata(payload) as Record<string, unknown>;
    expect(scrubbed).not.toHaveProperty('token');
    expect(scrubbed).not.toHaveProperty('ACCESS_TOKEN');
    expect(scrubbed).not.toHaveProperty('clientSecret');
    expect(scrubbed).not.toHaveProperty('Password');
    expect(scrubbed).not.toHaveProperty('apiKey');
    expect(scrubbed).not.toHaveProperty('Authorization');
    expect(scrubbed).not.toHaveProperty('cookie');
    expect(scrubbed).not.toHaveProperty('privateKey');
    expect(scrubbed.phone).toBe('***0056');
    expect(scrubbed.msisdn).toBe('***2222');
    expect(scrubbed.jid).toBe('***4444');
    expect(scrubbed.sha256).toBe(sha256);
    expect(scrubbed.snapshotSha256).toBe(sha256);
    expect(scrubbed.createdAt).toBe('2026-12-20T06:00:00.000Z');
    expect(scrubbed.phoneDigits).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(scrubbed.sessionId).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(scrubbed.detail).toBe('Call failed for ***8888');
    expect(scrubbed.self).toBe('[Circular]');

    const nested = scrubbed.nested as Record<string, unknown>;
    expect(nested).not.toHaveProperty('refreshToken');
    expect(nested.from).toBe('***6666');
    expect(nested.updatedAt).toBe('2026-12-20T06:01:00.000Z');

    const events = scrubbed.events as Array<Record<string, unknown>>;
    expect(events[0]).not.toHaveProperty('passwordHash');
    expect(events[0].to).toBe('***3333');
  });

  it('shouldRecordHeartbeat enforces 60s deduplication and immediate state-transition recording', () => {
    const t0 = 1_700_000_000_000;
    expect(
      shouldRecordHeartbeat({ prevState: null, nextState: 'READY', lastHeartbeatAtMs: null, nowMs: t0 }),
    ).toBe(true);
    expect(
      shouldRecordHeartbeat({
        prevState: 'READY',
        nextState: 'READY',
        lastHeartbeatAtMs: t0,
        nowMs: t0 + HEARTBEAT_DEDUP_WINDOW_MS - 1,
      }),
    ).toBe(false);
    expect(
      shouldRecordHeartbeat({
        prevState: 'READY',
        nextState: 'READY',
        lastHeartbeatAtMs: t0,
        nowMs: t0 + HEARTBEAT_DEDUP_WINDOW_MS,
      }),
    ).toBe(true);
    expect(
      shouldRecordHeartbeat({
        prevState: 'READY',
        nextState: 'DISCONNECTED',
        lastHeartbeatAtMs: t0,
        nowMs: t0 + 1_000,
      }),
    ).toBe(true);
  });

  it('computeEventLogCutoffDate subtracts 14 days by default', () => {
    const now = new Date('2026-12-20T12:00:00.000Z');
    const cutoff = computeEventLogCutoffDate(now);
    expect(cutoff.toISOString()).toBe('2026-12-06T12:00:00.000Z');
    expect(now.getTime() - cutoff.getTime()).toBe(EVENT_LOG_RETENTION_DAYS * 86_400_000);
    expect(computeEventLogCutoffDate(now, 7).toISOString()).toBe('2026-12-13T12:00:00.000Z');
  });

  it('mapEngineStatusToSessionState maps all engine statuses deterministically', () => {
    expect(mapEngineStatusToSessionState('INITIALIZING')).toBe('INITIALIZING');
    expect(mapEngineStatusToSessionState('AUTHENTICATING')).toBe('INITIALIZING');
    expect(mapEngineStatusToSessionState('QR_PENDING')).toBe('QR_PENDING');
    expect(mapEngineStatusToSessionState('PAIRING_REQUIRED')).toBe('QR_PENDING');
    expect(mapEngineStatusToSessionState('AUTHENTICATED')).toBe('AUTHENTICATED');
    expect(mapEngineStatusToSessionState('READY')).toBe('READY');
    expect(mapEngineStatusToSessionState('RATE_LIMITED')).toBe('RATE_LIMITED');
    expect(mapEngineStatusToSessionState('UNPAIRED')).toBe('AUTH_FAILURE');
    expect(mapEngineStatusToSessionState('AUTH_FAILURE')).toBe('AUTH_FAILURE');
    expect(mapEngineStatusToSessionState('ERROR')).toBe('DISCONNECTED');
    expect(mapEngineStatusToSessionState('DISCONNECTED')).toBe('DISCONNECTED');
    expect(mapEngineStatusToSessionState('RECONNECTING')).toBe('DISCONNECTED');
  });

  it('normalizeFleetSessionKeys & sanitizeEventPayload preserve canonical DB keys, handle control row, and mask PII in reasons/metadata/authDirPath', () => {
    expect(normalizeFleetSessionKeys({ phoneDigits: FLEET_MASTER_PHONE_DIGITS })).toEqual({
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      sessionId: FLEET_MASTER_DISK_SESSION_ID,
      authDirPath: '',
    });

    expect(
      normalizeFleetSessionKeys({
        sessionId: CONTROL_SESSION_ID,
        phoneDigits: null,
        authDirPath: 'control',
      }),
    ).toEqual({
      phoneDigits: null,
      sessionId: CONTROL_SESSION_ID,
      authDirPath: 'control',
    });

    const canonicalKeys = normalizeFleetSessionKeys({
      phoneDigits: '+971505760056',
      sessionId: FLEET_MASTER_DISK_SESSION_ID,
      authDirPath: '.wwebjs_auth/session-971505760056',
    });
    expect(canonicalKeys.phoneDigits).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(canonicalKeys.sessionId).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(canonicalKeys.authDirPath).toBe('.wwebjs_auth/session-***0056');

    const sanitized = sanitizeEventPayload({
      sessionId: FLEET_MASTER_DISK_SESSION_ID,
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      eventType: 'DISCONNECT',
      reason: 'Lost +971505760056 socket',
      metadata: { secret: 'hide', phone: '+971505760056', sha256: 'c'.repeat(64) },
    });
    expect(sanitized.phoneDigits).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(sanitized.sessionId).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(sanitized.authDirPath).toBe('');
    expect(sanitized.reason).toBe('Lost ***0056 socket');
    expect(sanitized.metadata).toEqual({ phone: '***0056', sha256: 'c'.repeat(64) });
  });

  it('Gate 2 boundary: scrubs all secret key variants, short phones, arrays, circular refs, and all-digit SHA-256 digests', () => {
    const hexSha = '0123456789abcdef'.repeat(4);
    const digitSha = '0'.repeat(64);
    const uuid = '550e8400-e29b-41d4-a716-446655440000';
    const iso = '2026-12-20T06:00:00.000Z';

    expect(maskPhoneE164('12')).toBe('***0000');
    expect(maskPhoneE164('')).toBe('***0000');
    expect(
      maskPhoneMentionsInText(
        `sha=${hexSha} dsha=${digitSha} uuid=${uuid} iso=${iso} jid1=971505760056@c.us jid2=971505760056@s.whatsapp.net`,
      ),
    ).toBe(`sha=${hexSha} dsha=${digitSha} uuid=${uuid} iso=${iso} jid1=***0056 jid2=***0056`);

    const nested: Record<string, unknown> = {
      Token: 't1',
      SECRET_KEY: 's1',
      userPassword: 'p1',
      accessToken: 'a1',
      api_key: 'k1',
      authorization: 'auth1',
      cookie: 'c1',
      privateKey: 'pk1',
      phone: '12',
      msisdn: 971505760056,
      arr: [{ token: 'inner', jid: '971505760056@s.whatsapp.net' }, null, undefined],
    };
    nested.self = nested;

    const scrubbed = scrubSensitiveMetadata(nested) as Record<string, unknown>;
    for (const secretKey of [
      'Token',
      'SECRET_KEY',
      'userPassword',
      'accessToken',
      'api_key',
      'authorization',
      'cookie',
      'privateKey',
    ]) {
      expect(scrubbed).not.toHaveProperty(secretKey);
    }
    expect(scrubbed.phone).toBe('***0000');
    expect(scrubbed.msisdn).toBe('***0056');
    expect(scrubbed.self).toBe('[Circular]');
    const arr = scrubbed.arr as Array<Record<string, unknown> | null | undefined>;
    expect(arr[0]).toEqual({ jid: '***0056' });
    expect(arr[1]).toBeNull();
    expect(arr[2]).toBeUndefined();
  });

  it('Gate 2 boundary: 14-day TTL keeps 13.99d and prunes 14.01d', () => {
    const now = new Date('2026-12-20T00:00:00.000Z');
    const cutoff = computeEventLogCutoffDate(now, 14);
    const keepDate = new Date(now.getTime() - 13.99 * 86_400_000);
    const pruneDate = new Date(now.getTime() - 14.01 * 86_400_000);

    expect(keepDate < cutoff).toBe(false);
    expect(pruneDate < cutoff).toBe(true);
  });
});

function createMockPrisma(initialSession: FleetSessionRecord | null = null) {
  let stored: FleetSessionRecord | null = initialSession ? { ...initialSession } : null;
  const eventLogs: Array<Record<string, unknown>> = [];

  const mock: FleetPersistencePrismaLike = {
    whatsAppFleetSession: {
      findFirst: vi.fn(async () => (stored ? { ...stored } : null)),
      create: vi.fn(async ({ data }: Record<string, unknown>) => {
        stored = { id: 'sess-row-1', ...(data as FleetSessionRecord) };
        return { ...stored };
      }),
      update: vi.fn(async ({ data }: Record<string, unknown>) => {
        stored = { ...(stored as FleetSessionRecord), ...(data as Partial<FleetSessionRecord>) };
        return { ...stored };
      }),
    },
    whatsAppSessionEventLog: {
      create: vi.fn(async ({ data }: Record<string, unknown>) => {
        eventLogs.push(data as Record<string, unknown>);
        return data;
      }),
      deleteMany: vi.fn(async () => ({ count: 4 })),
    },
  };

  return { mock, getStored: () => stored, eventLogs };
}

describe('WhatsAppFleetPersistenceService', () => {
  it('hydrateSessionMetadata returns persisted metadata and seeds heartbeat deduplication', async () => {
    const t0 = 1_700_000_000_000;
    const { mock } = createMockPrisma({
      id: 'row-0',
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      sessionId: FLEET_MASTER_DISK_SESSION_ID,
      state: 'READY',
      authDirPath: `.wwebjs_auth/${FLEET_MASTER_DISK_SESSION_ID}`,
      reconnectAttempts: 2,
      rateLimitedUntil: null,
      lastHeartbeatAt: new Date(t0),
      pairedAt: new Date(t0 - 10_000),
    });
    const service = new WhatsAppFleetPersistenceService(mock);

    const hydrated = await service.hydrateSessionMetadata(FLEET_MASTER_DISK_SESSION_ID);
    expect(hydrated).toMatchObject({
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      sessionId: FLEET_MASTER_DISK_SESSION_ID,
      state: 'READY',
      reconnectAttempts: 2,
    });

    // Within 60s window after hydration -> deduplicated without DB write
    const recorded = await service.recordHeartbeat({
      sessionId: FLEET_MASTER_DISK_SESSION_ID,
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      state: 'READY',
      nowMs: t0 + 15_000,
    });
    expect(recorded).toBe(false);
    expect(mock.whatsAppFleetSession.update).not.toHaveBeenCalled();
  });

  it('recordLifecycleEvent preserves canonical phoneDigits/sessionId while masking PII/secrets and handling P2002 collision', async () => {
    const existingRow: FleetSessionRecord = {
      id: 'row-collision',
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      sessionId: FLEET_MASTER_DISK_SESSION_ID,
      state: 'INITIALIZING',
      authDirPath: '.wwebjs_auth/session-***0056',
      reconnectAttempts: 0,
    };
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce(null) // initial lookup in recordLifecycleEvent
      .mockResolvedValueOnce(null) // lookup inside upsertSessionSafe
      .mockResolvedValueOnce(existingRow); // recovery lookup after P2002

    const p2002Error = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
    const update = vi.fn(async ({ data }: Record<string, unknown>) => ({
      ...existingRow,
      ...(data as Partial<FleetSessionRecord>),
    }));
    const eventCreate = vi.fn(async (args: Record<string, unknown>) => args);

    const prismaMock: FleetPersistencePrismaLike = {
      whatsAppFleetSession: {
        findFirst,
        create: vi.fn(async () => {
          throw p2002Error;
        }),
        update,
      },
      whatsAppSessionEventLog: {
        create: eventCreate,
        deleteMany: vi.fn(async () => ({ count: 0 })),
      },
    };

    const service = new WhatsAppFleetPersistenceService(prismaMock);
    await expect(
      service.recordLifecycleEvent({
        sessionId: FLEET_MASTER_DISK_SESSION_ID,
        phoneDigits: '+971505760056',
        eventType: 'RATE_LIMIT_429',
        state: 'RATE_LIMITED',
        reason: '429 on +971505760056',
        metadata: { token: 'secret-jwt', phone: '+971505760056', sha256: 'd'.repeat(64) },
      }),
    ).resolves.toBeUndefined();

    expect(update).toHaveBeenCalledTimes(1);
    expect(eventCreate).toHaveBeenCalledTimes(1);
    const loggedData = eventCreate.mock.calls[0][0].data as Record<string, unknown>;
    expect(loggedData.phoneDigits).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(loggedData.sessionId).toBe(FLEET_MASTER_DISK_SESSION_ID);
    expect(loggedData.reason).toBe('429 on ***0056');
    expect(loggedData.metadata).toEqual({ phone: '***0056', sha256: 'd'.repeat(64) });
  });

  it('persists non-SIM control row linda-outreach-control with phoneDigits: null', async () => {
    const { mock, getStored, eventLogs } = createMockPrisma();
    const service = new WhatsAppFleetPersistenceService(mock);

    await service.recordLifecycleEvent({
      sessionId: CONTROL_SESSION_ID,
      phoneDigits: null,
      eventType: 'BOOT',
      state: 'READY',
      authDirPath: 'control',
    });

    expect(mock.whatsAppFleetSession.findFirst).toHaveBeenCalledWith({
      where: { OR: [{ sessionId: CONTROL_SESSION_ID }] },
    });
    expect(getStored()).toMatchObject({
      phoneDigits: null,
      sessionId: CONTROL_SESSION_ID,
      authDirPath: 'control',
    });
    expect(eventLogs[0]).toMatchObject({
      phoneDigits: null,
      sessionId: CONTROL_SESSION_ID,
    });
  });

  it('recordHeartbeat deduplicates 60s steady ticks and logs HEARTBEAT_TRANSITION on state change', async () => {
    const { mock, eventLogs } = createMockPrisma({
      id: 'row-1',
      phoneDigits: SECONDARY_PHONE_DIGITS,
      sessionId: SECONDARY_SESSION_ID,
      state: 'READY',
      authDirPath: '',
      reconnectAttempts: 0,
      lastHeartbeatAt: new Date(1_700_000_000_000),
    });
    const service = new WhatsAppFleetPersistenceService(mock);
    const t0 = 1_700_000_000_000;

    // Seed cache from DB via hydrate
    await service.hydrateSessionMetadata(SECONDARY_SESSION_ID);

    // Steady within 60s -> skipped
    expect(
      await service.recordHeartbeat({
        sessionId: SECONDARY_SESSION_ID,
        phoneDigits: SECONDARY_PHONE_DIGITS,
        state: 'READY',
        nowMs: t0 + 30_000,
      }),
    ).toBe(false);

    // Steady after 60s -> updates session without HEARTBEAT_TRANSITION log
    expect(
      await service.recordHeartbeat({
        sessionId: SECONDARY_SESSION_ID,
        phoneDigits: SECONDARY_PHONE_DIGITS,
        state: 'READY',
        nowMs: t0 + 60_000,
      }),
    ).toBe(true);
    expect(eventLogs).toHaveLength(0);

    // State transition -> updates session AND creates HEARTBEAT_TRANSITION event log
    expect(
      await service.recordHeartbeat({
        sessionId: SECONDARY_SESSION_ID,
        phoneDigits: SECONDARY_PHONE_DIGITS,
        state: 'DISCONNECTED',
        nowMs: t0 + 65_000,
      }),
    ).toBe(true);
    expect(eventLogs).toHaveLength(1);
    expect(eventLogs[0]).toMatchObject({
      eventType: 'HEARTBEAT_TRANSITION',
      stateBefore: 'READY',
      stateAfter: 'DISCONNECTED',
    });
  });

  it('pruneOldEventLogs applies 14-day cutoff and returns deleted count', async () => {
    const { mock } = createMockPrisma();
    const service = new WhatsAppFleetPersistenceService(mock);
    const now = new Date('2026-12-20T03:00:00.000Z');

    const deleted = await service.pruneOldEventLogs(now);
    expect(deleted).toBe(4);
    expect(mock.whatsAppSessionEventLog.deleteMany).toHaveBeenCalledWith({
      where: { createdAt: { lt: new Date('2026-12-06T03:00:00.000Z') } },
    });
  });

  it('never throws when Prisma operations reject', async () => {
    const failingPrisma: FleetPersistencePrismaLike = {
      whatsAppFleetSession: {
        findFirst: vi.fn(async () => {
          throw new Error('DB down');
        }),
        create: vi.fn(async () => {
          throw new Error('DB down');
        }),
        update: vi.fn(async () => {
          throw new Error('DB down');
        }),
      },
      whatsAppSessionEventLog: {
        create: vi.fn(async () => {
          throw new Error('DB down');
        }),
        deleteMany: vi.fn(async () => {
          throw new Error('DB down');
        }),
      },
    };

    const service = new WhatsAppFleetPersistenceService(failingPrisma);
    await expect(service.hydrateSessionMetadata(FLEET_MASTER_DISK_SESSION_ID)).resolves.toBeNull();
    await expect(
      service.recordLifecycleEvent({
        sessionId: FLEET_MASTER_DISK_SESSION_ID,
        phoneDigits: FLEET_MASTER_PHONE_DIGITS,
        eventType: 'BOOT',
        state: 'INITIALIZING',
      }),
    ).resolves.toBeUndefined();
    await expect(
      service.recordHeartbeat({
        sessionId: FLEET_MASTER_DISK_SESSION_ID,
        phoneDigits: FLEET_MASTER_PHONE_DIGITS,
        state: 'READY',
      }),
    ).resolves.toBe(false);
    await expect(service.pruneOldEventLogs()).resolves.toBe(0);
  });

  it('Gate 2 boundary: recovers safely when phoneDigits collides with a different sessionId (no id field)', async () => {
    const existingRow: FleetSessionRecord = {
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      sessionId: FLEET_MASTER_DISK_SESSION_ID,
      state: 'READY',
      authDirPath: `.wwebjs_auth/${FLEET_MASTER_DISK_SESSION_ID}`,
      reconnectAttempts: 1,
    };
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ...existingRow });
    const p2002 = Object.assign(new Error('Unique constraint failed on sessionId'), { code: 'P2002' });
    const update = vi.fn(async ({ data }: Record<string, unknown>) => ({
      ...existingRow,
      ...(data as Partial<FleetSessionRecord>),
    }));
    const eventCreate = vi.fn(async (args: Record<string, unknown>) => args);

    const service = new WhatsAppFleetPersistenceService({
      whatsAppFleetSession: {
        findFirst,
        create: vi.fn(async () => {
          throw p2002;
        }),
        update,
      },
      whatsAppSessionEventLog: {
        create: eventCreate,
        deleteMany: vi.fn(async () => ({ count: 0 })),
      },
    });

    await service.recordLifecycleEvent({
      sessionId: 'session-master',
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      eventType: 'BOOT',
      state: 'INITIALIZING',
    });

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { sessionId: FLEET_MASTER_DISK_SESSION_ID } }),
    );
    expect(eventCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sessionId: FLEET_MASTER_DISK_SESSION_ID,
          phoneDigits: FLEET_MASTER_PHONE_DIGITS,
        }),
      }),
    );
  });

  it('listPersistedSessions rehydrates all durable sessions after a simulated server restart', async () => {
    const findMany = vi.fn(async () => [
      {
        phoneDigits: FLEET_MASTER_PHONE_DIGITS,
        sessionId: FLEET_MASTER_DISK_SESSION_ID,
        state: 'READY',
        authDirPath: `/tmp/auth/${FLEET_MASTER_DISK_SESSION_ID}`,
        reconnectAttempts: 0,
        rateLimitedUntil: null,
        lastHeartbeatAt: new Date('2026-12-25T00:00:00.000Z'),
        pairedAt: new Date('2026-12-24T00:00:00.000Z'),
        disconnectedAt: null,
        disconnectReason: null,
      },
    ]);
    const service = new WhatsAppFleetPersistenceService({
      whatsAppFleetSession: {
        findFirst: vi.fn(async () => null),
        findMany,
        create: vi.fn(async () => ({}) as never),
        update: vi.fn(async () => ({}) as never),
      },
      whatsAppSessionEventLog: {
        create: vi.fn(async () => ({})),
        deleteMany: vi.fn(async () => ({ count: 0 })),
      },
    });

    const sessions = await service.listPersistedSessions();
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      sessionId: FLEET_MASTER_DISK_SESSION_ID,
      state: 'READY',
    });
  });

  it('Gate 2 regression: keeps distinct numbers sharing last 4 digits separated and preserves linda-outreach-control phoneDigits=null', async () => {
    const lineA = '971501110056';
    const lineB = '971502220056';

    const keysA = normalizeFleetSessionKeys({ phoneDigits: lineA, sessionId: `session-${lineA}` });
    const keysB = normalizeFleetSessionKeys({ phoneDigits: lineB, sessionId: `session-${lineB}` });
    expect(keysA.phoneDigits).toBe(lineA);
    expect(keysA.sessionId).toBe(`session-${lineA}`);
    expect(keysB.phoneDigits).toBe(lineB);
    expect(keysB.sessionId).toBe(`session-${lineB}`);
    expect(keysA.phoneDigits).not.toBe(keysB.phoneDigits);
    expect(keysA.sessionId).not.toBe(keysB.sessionId);

    const scrubbedA = scrubSensitiveMetadata({ phoneDigits: lineA, sessionId: `session-${lineA}`, phone: `+${lineA}` }) as Record<string, unknown>;
    const scrubbedB = scrubSensitiveMetadata({ phoneDigits: lineB, sessionId: `session-${lineB}`, phone: `+${lineB}` }) as Record<string, unknown>;
    expect(scrubbedA.phoneDigits).toBe(lineA);
    expect(scrubbedB.phoneDigits).toBe(lineB);
    expect(scrubbedA.phone).toBe('***0056');
    expect(scrubbedB.phone).toBe('***0056');

    expect(
      normalizeFleetSessionKeys({ sessionId: CONTROL_SESSION_ID, phoneDigits: lineA, authDirPath: 'control' }),
    ).toEqual({
      phoneDigits: null,
      sessionId: CONTROL_SESSION_ID,
      authDirPath: 'control',
    });

    const legacySlot = `${['s', 'im'].join('')}-0`;
    for (const invalid of [legacySlot, `session-${legacySlot}`, 'session-session-971505760056', '***9999', '']) {
      expect(normalizeFleetSessionKeys({ sessionId: invalid }).phoneDigits).toBeNull();
    }

    const createdSessions: Array<Record<string, unknown>> = [];
    const service = new WhatsAppFleetPersistenceService({
      whatsAppFleetSession: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(async ({ data }: Record<string, unknown>) => {
          const row = { id: `row-${createdSessions.length + 1}`, ...(data as Record<string, unknown>) };
          createdSessions.push(row);
          return row as never;
        }),
        update: vi.fn(async () => ({}) as never),
      },
      whatsAppSessionEventLog: {
        create: vi.fn(async () => ({})),
        deleteMany: vi.fn(async () => ({ count: 0 })),
      },
    });

    await service.recordLifecycleEvent({ sessionId: `session-${lineA}`, phoneDigits: lineA, eventType: 'BOOT', state: 'READY' });
    await service.recordLifecycleEvent({ sessionId: `session-${lineB}`, phoneDigits: lineB, eventType: 'BOOT', state: 'READY' });
    expect(createdSessions.map((r) => r.phoneDigits)).toEqual([lineA, lineB]);
  });
});
