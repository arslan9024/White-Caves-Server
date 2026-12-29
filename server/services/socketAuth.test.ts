import http from 'node:http';
import jwt from 'jsonwebtoken';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type { Server as SocketIOServer } from 'socket.io';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JWT_SECRET } from '../config/env.js';
import { RealtimeService } from '../websocket/realtimeService.js';
import {
  ADMIN_FLEET_ROOM,
  CRM_ROOM,
  evaluateHandshakeAuth,
  extractHandshakeToken,
  isFleetAdminRole,
  scrubAdminFleetPayload,
  verifySocketJwtClaims,
} from './socketAuth.fp.js';
import { SocketServer } from './socketServer.js';

describe('socketAuth.fp (pure FP handshake auth & AEG-043-P)', () => {
  it('extractHandshakeToken prioritizes auth.token, supports Bearer headers, and rejects blank/missing', () => {
    expect(
      extractHandshakeToken({
        auth: { token: '  jwt-from-auth  ' },
        headers: { authorization: 'Bearer jwt-from-header' },
      }),
    ).toBe('jwt-from-auth');

    expect(
      extractHandshakeToken({
        auth: { token: 'Bearer jwt-prefixed-auth' },
        headers: { authorization: 'Bearer jwt-from-header' },
      }),
    ).toBe('jwt-prefixed-auth');

    expect(
      extractHandshakeToken({
        auth: { token: '   ' },
        headers: { authorization: 'bearer jwt-case-insensitive' },
      }),
    ).toBe('jwt-case-insensitive');

    expect(extractHandshakeToken({ auth: {}, headers: {} })).toBeNull();
    expect(extractHandshakeToken({ headers: { authorization: 'Basic abc' } })).toBeNull();
    expect(extractHandshakeToken(null)).toBeNull();
  });

  it('isFleetAdminRole permits owner, admin, and canonical aliases while denying non-admins', () => {
    expect(isFleetAdminRole('owner')).toBe(true);
    expect(isFleetAdminRole('admin')).toBe(true);
    expect(isFleetAdminRole('MANAGING_DIRECTOR')).toBe(true);
    expect(isFleetAdminRole('lion')).toBe(true);
    expect(isFleetAdminRole('real_estate_company')).toBe(true);
    expect(isFleetAdminRole('super_admin')).toBe(true);

    expect(isFleetAdminRole('agent')).toBe(false);
    expect(isFleetAdminRole('broker')).toBe(false);
    expect(isFleetAdminRole('hunter')).toBe(false);
    expect(isFleetAdminRole('guest')).toBe(false);
    expect(isFleetAdminRole('')).toBe(false);
    expect(isFleetAdminRole(null)).toBe(false);
    expect(isFleetAdminRole(undefined)).toBe(false);
  });

  it('verifySocketJwtClaims & evaluateHandshakeAuth classify admin, non-admin, expired/invalid, and anonymous', () => {
    const adminToken = jwt.sign(
      { id: 'md-1', role: 'managing_director', email: 'md@whitecaves.ae', departmentId: 'exec' },
      JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    );
    const agentToken = jwt.sign(
      { sub: 'agent-1', role: 'agent', departmentId: 'sales' },
      JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    );
    const expiredToken = jwt.sign(
      { id: 'owner-1', role: 'owner' },
      JWT_SECRET,
      { algorithm: 'HS256', expiresIn: -10 },
    );
    const badSigToken = jwt.sign({ id: 'owner-1', role: 'owner' }, 'wrong-secret', {
      algorithm: 'HS256',
    });

    expect(verifySocketJwtClaims(adminToken)).toEqual({
      id: 'md-1',
      email: 'md@whitecaves.ae',
      role: 'managing_director',
      canonicalRole: 'owner',
      departmentId: 'exec',
    });

    expect(evaluateHandshakeAuth({ auth: { token: adminToken } })).toEqual({
      authenticated: true,
      isFleetAdmin: true,
      user: {
        id: 'md-1',
        email: 'md@whitecaves.ae',
        role: 'managing_director',
        canonicalRole: 'owner',
        departmentId: 'exec',
      },
    });

    expect(evaluateHandshakeAuth({ auth: { token: agentToken } })).toEqual({
      authenticated: true,
      isFleetAdmin: false,
      user: {
        id: 'agent-1',
        role: 'agent',
        canonicalRole: 'agent',
        departmentId: 'sales',
      },
    });

    expect(evaluateHandshakeAuth({ auth: { token: expiredToken } })).toEqual({
      authenticated: false,
      isFleetAdmin: false,
      user: null,
    });
    expect(evaluateHandshakeAuth({ auth: { token: badSigToken } })).toEqual({
      authenticated: false,
      isFleetAdmin: false,
      user: null,
    });
    expect(evaluateHandshakeAuth({})).toEqual({
      authenticated: false,
      isFleetAdmin: false,
      user: null,
    });
  });

  it('scrubAdminFleetPayload masks phones, strips secrets case-insensitively, and preserves SHA-256 digests', () => {
    const sha256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
    const uuid = '550e8400-e29b-41d4-a716-446655440000';
    const scrubbed = scrubAdminFleetPayload({
      phoneDigits: '971505760056',
      sessionId: 'session-971505760056',
      phone: '+971505760056',
      msisdn: '971521234567',
      from: '971559990001@c.us',
      token: 'leak-token',
      CLIENT_SECRET: 'leak-secret',
      password: 'leak-password',
      apiKey: 'leak-key',
      sha256,
      snapshotSha256: sha256,
      msisdnHash: sha256,
      createdAt: '2026-12-20T06:00:00.000Z',
      note: `SIM +971505760056 req=${uuid}`,
    }) as Record<string, unknown>;

    expect(scrubbed).not.toHaveProperty('token');
    expect(scrubbed).not.toHaveProperty('CLIENT_SECRET');
    expect(scrubbed).not.toHaveProperty('password');
    expect(scrubbed).not.toHaveProperty('apiKey');
    expect(scrubbed.phoneDigits).toBe('971505760056');
    expect(scrubbed.sessionId).toBe('session-971505760056');
    expect(scrubbed.phone).toBe('***0056');
    expect(scrubbed.msisdn).toBe('***4567');
    expect(scrubbed.from).toBe('***0001');
    expect(scrubbed.sha256).toBe(sha256);
    expect(scrubbed.snapshotSha256).toBe(sha256);
    expect(scrubbed.msisdnHash).toBe(sha256);
    expect(scrubbed.createdAt).toBe('2026-12-20T06:00:00.000Z');
    expect(scrubbed.note).toBe(`SIM ***0056 req=${uuid}`);
  });
});

function connectSocketClient(port: number, token?: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const client = ioClient(`http://localhost:${port}`, {
      transports: ['websocket'],
      ...(token ? { auth: { token } } : {}),
      autoConnect: false,
      reconnection: false,
    });
    client.once('connect', () => resolve(client));
    client.once('connect_error', (err) => reject(err));
    client.connect();
  });
}

function waitForEvent<T>(client: ClientSocket, event: string, timeoutMs = 400): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      client.off(event, onEvent);
      resolve(null);
    }, timeoutMs);
    const onEvent = (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    };
    client.once(event, onEvent);
  });
}

describe('SocketServer handshake auth & admin:fleet room isolation', () => {
  let httpServer: http.Server;
  let socketServer: SocketServer;
  let port: number;
  const activeClients: ClientSocket[] = [];

  beforeAll(async () => {
    httpServer = http.createServer();
    socketServer = new SocketServer(httpServer);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => {
        const addr = httpServer.address();
        if (addr && typeof addr === 'object') {
          port = addr.port;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    for (const client of activeClients) {
      client.disconnect();
    }
    socketServer.getIO().close?.();
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
  });

  it('allows anonymous sockets publicly without joining crm or admin:fleet', async () => {
    const anonClient = await connectSocketClient(port);
    activeClients.push(anonClient);

    const serverSocket = Array.from(
      (socketServer.getIO().sockets.sockets as Map<string, { rooms?: Set<string> }>).values(),
    ).find((s) => (s as { id?: string }).id === anonClient.id) as
      | { rooms: Set<string>; data: Record<string, unknown> }
      | undefined;

    expect(serverSocket?.data.userId).toBeNull();
    expect(serverSocket?.data.isFleetAdmin).toBe(false);
    expect(serverSocket?.rooms.has(CRM_ROOM)).toBe(false);
    expect(serverSocket?.rooms.has(ADMIN_FLEET_ROOM)).toBe(false);

    const fleetEventPromise = waitForEvent(anonClient, 'whatsapp:fleet:snapshot', 250);
    const crmEventPromise = waitForEvent(anonClient, 'lead:updated', 250);
    socketServer.emitToAdminFleet('whatsapp:fleet:snapshot', { readyCount: 1 });
    socketServer.emitLeadUpdated({ leadId: 'lead-1', action: 'updated', timestamp: new Date() });

    expect(await fleetEventPromise).toBeNull();
    expect(await crmEventPromise).toBeNull();
  });

  it('joins non-admin authenticated sockets to crm but excludes them from admin:fleet', async () => {
    const agentToken = jwt.sign({ id: 'agent-99', role: 'agent' }, JWT_SECRET, {
      algorithm: 'HS256',
    });
    const agentClient = await connectSocketClient(port, agentToken);
    activeClients.push(agentClient);

    const serverSocket = Array.from(
      (socketServer.getIO().sockets.sockets as Map<string, unknown>).values(),
    ).find((s) => (s as { id?: string }).id === agentClient.id) as
      | { rooms: Set<string>; data: Record<string, unknown> }
      | undefined;

    expect(serverSocket?.rooms.has(CRM_ROOM)).toBe(true);
    expect(serverSocket?.rooms.has(ADMIN_FLEET_ROOM)).toBe(false);

    const fleetEventPromise = waitForEvent(agentClient, 'whatsapp:fleet:snapshot', 250);
    const crmEventPromise = waitForEvent<{ leadId: string }>(agentClient, 'lead:updated', 1000);

    socketServer.emitToAdminFleet('whatsapp:fleet:snapshot', { readyCount: 2 });
    socketServer.emitLeadUpdated({ leadId: 'lead-crm-1', action: 'created', timestamp: new Date() });

    expect(await fleetEventPromise).toBeNull();
    expect((await crmEventPromise)?.leadId).toBe('lead-crm-1');
  });

  it('joins owner/admin sockets to both crm and admin:fleet and scrubs emitted payloads', async () => {
    const ownerToken = jwt.sign({ id: 'md-1', role: 'owner' }, JWT_SECRET, { algorithm: 'HS256' });
    const adminToken = jwt.sign({ id: 'adm-1', role: 'admin' }, JWT_SECRET, { algorithm: 'HS256' });
    const ownerClient = await connectSocketClient(port, ownerToken);
    const adminClient = await connectSocketClient(port, adminToken);
    activeClients.push(ownerClient, adminClient);

    const ownerSocket = Array.from(
      (socketServer.getIO().sockets.sockets as Map<string, unknown>).values(),
    ).find((s) => (s as { id?: string }).id === ownerClient.id) as
      | { rooms: Set<string> }
      | undefined;
    expect(ownerSocket?.rooms.has(CRM_ROOM)).toBe(true);
    expect(ownerSocket?.rooms.has(ADMIN_FLEET_ROOM)).toBe(true);

    const sha256 = 'f'.repeat(64);
    const ownerFleetPromise = waitForEvent<Record<string, unknown>>(ownerClient, 'fleet:health', 1000);
    const adminFleetPromise = waitForEvent<Record<string, unknown>>(adminClient, 'fleet:health', 1000);

    socketServer.emitToAdminFleet('fleet:health', {
      phoneDigits: '971505760056',
      phone: '+971505760056',
      token: 'must-strip',
      secret: 'must-strip',
      password: 'must-strip',
      sha256,
    });

    const ownerPayload = await ownerFleetPromise;
    const adminPayload = await adminFleetPromise;
    for (const received of [ownerPayload, adminPayload]) {
      expect(received).not.toBeNull();
      expect(received?.phone).toBe('***0056');
      expect(received?.sha256).toBe(sha256);
      expect(received).not.toHaveProperty('token');
      expect(received).not.toHaveProperty('secret');
      expect(received).not.toHaveProperty('password');
    }
  });
});

describe('Gate 2 Challenger probes: shared-io co-existence & AEG-043-P regressions', () => {
  it('supports SocketServer + RealtimeService({ existingIo }) for {sub,role,departmentId}, Bearer headers, non-admins, and anonymous', async () => {
    const httpServer = http.createServer();
    const socketServer = new SocketServer(httpServer);
    const realtime = new RealtimeService(httpServer, {
      existingIo: socketServer.getIO() as unknown as SocketIOServer,
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => resolve());
    });
    const addr = httpServer.address() as { port: number };
    const port = addr.port;

    const mdToken = jwt.sign(
      { sub: 'sub-md-1', role: 'managing_director', departmentId: 'exec' },
      JWT_SECRET,
      { algorithm: 'HS256' },
    );
    const superAdminToken = jwt.sign(
      { sub: 'sub-sa-1', role: 'super_admin', departmentId: 'ops' },
      JWT_SECRET,
      { algorithm: 'HS256' },
    );
    const brokerToken = jwt.sign({ sub: 'sub-broker-1', role: 'broker' }, JWT_SECRET, {
      algorithm: 'HS256',
    });
    const hunterToken = jwt.sign({ sub: 'sub-hunter-1', role: 'hunter' }, JWT_SECRET, {
      algorithm: 'HS256',
    });
    const guestToken = jwt.sign({ sub: 'sub-guest-1', role: 'guest' }, JWT_SECRET, {
      algorithm: 'HS256',
    });
    const expiredToken = jwt.sign({ sub: 'sub-exp-1', role: 'owner' }, JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: -5,
    });
    const tamperedToken = jwt.sign({ sub: 'sub-bad-1', role: 'owner' }, 'wrong-secret', {
      algorithm: 'HS256',
    });

    const connectOpts = (opts: { authToken?: string; authHeader?: string }) =>
      new Promise<{ client: ClientSocket; connectedEvent: unknown }>((resolve, reject) => {
        const client = ioClient(`http://localhost:${port}`, {
          transports: ['websocket'],
          autoConnect: false,
          reconnection: false,
          ...(opts.authToken !== undefined ? { auth: { token: opts.authToken } } : {}),
          ...(opts.authHeader !== undefined ? { extraHeaders: { authorization: opts.authHeader } } : {}),
        });
        let connectedEvent: unknown = null;
        client.on('connected', (payload) => {
          connectedEvent = payload;
        });
        client.once('connect', () => setTimeout(() => resolve({ client, connectedEvent }), 50));
        client.once('connect_error', reject);
        client.connect();
      });

    const clients = await Promise.all([
      connectOpts({ authToken: `Bearer ${mdToken}` }),
      connectOpts({ authHeader: `Bearer ${superAdminToken}` }),
      connectOpts({ authToken: brokerToken }),
      connectOpts({ authToken: hunterToken }),
      connectOpts({ authToken: guestToken }),
      connectOpts({ authToken: expiredToken }),
      connectOpts({ authToken: tamperedToken }),
      connectOpts({}),
    ]);

    try {
      expect(clients[0].connectedEvent).toMatchObject({ userId: 'sub-md-1', userRole: 'managing_director', departmentId: 'exec' });
      expect(clients[1].connectedEvent).toMatchObject({ userId: 'sub-sa-1', userRole: 'super_admin', departmentId: 'ops' });
      expect(clients[5].connectedEvent).toBeNull();
      expect(clients[6].connectedEvent).toBeNull();
      expect(clients[7].connectedEvent).toBeNull();

      const adminPromises = [
        waitForEvent<Record<string, unknown>>(clients[0].client, 'fleet:boot-probe', 500),
        waitForEvent<Record<string, unknown>>(clients[1].client, 'fleet:boot-probe', 500),
      ];
      const nonAdminPromises = clients
        .slice(2)
        .map((c) => waitForEvent<Record<string, unknown>>(c.client, 'fleet:boot-probe', 200));

      socketServer.emitToAdminFleet('fleet:boot-probe', { phone: '+971505760056', secret: 'leak' });

      const adminResults = await Promise.all(adminPromises);
      const nonAdminResults = await Promise.all(nonAdminPromises);
      expect(adminResults[0]).toEqual({ phone: '***0056' });
      expect(adminResults[1]).toEqual({ phone: '***0056' });
      for (const r of nonAdminResults) {
        expect(r).toBeNull();
      }
    } finally {
      for (const c of clients) c.client.disconnect();
      realtime.stop();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  });

  it('REGRESSION AEG-043-P: scrubAdminFleetPayload must mask numeric phone fields and hyphen-prefixed session phone mentions', () => {
    const numeric = scrubAdminFleetPayload({
      phone: 971505760056,
      msisdn: 971521234567,
    }) as Record<string, unknown>;
    expect(numeric.phone).toBe('***0056');
    expect(numeric.msisdn).toBe('***4567');

    const hyphenated = scrubAdminFleetPayload({
      detail: 'session-971505760056 disconnected',
    }) as Record<string, unknown>;
    expect(hyphenated.detail).toBe('session-***0056 disconnected');
  });
});
