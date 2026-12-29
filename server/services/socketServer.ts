/**
 * Socket.io Server — White Caves Real-time Infrastructure
 *
 * Attaches to the Node.js http.Server and provides real-time event
 * broadcasting for WhatsApp Meta/Linda channels, CRM notifications,
 * lead/conversation updates, agent presence, and `admin:fleet` telemetry.
 */

import { createRequire } from 'module';
import type { Server as HttpServer } from 'http';
import { CORS_ORIGINS } from '../config/env.js';
import { buildAllowedCorsOrigins, isCorsOriginAllowed } from '../config/cors.js';
import { createLogger } from '../utils/logger.js';
import { whatsappPairingService } from './linda/whatsappPairing.service.js';
import {
  ADMIN_FLEET_ROOM,
  CRM_ROOM,
  evaluateHandshakeAuth,
  scrubAdminFleetPayload,
  type SocketJwtClaims,
} from './socketAuth.fp.js';
import type {
  AgentPresencePayload,
  ConversationUpdatedPayload,
  CrmNotificationPayload,
  IoLike,
  LeadUpdatedPayload,
  LindaCampaignTelemetryPayload,
  LindaConnectionStatePayload,
  LindaHotLeadEscalationPayload,
  LindaMessagePayload,
  MetaHandoffPayload,
  MetaMessagePayload,
  MetaStatusPayload,
  SocketLike,
} from './socketPayloads.js';

export type {
  AgentPresencePayload,
  ConversationUpdatedPayload,
  CrmNotificationPayload,
  IoLike,
  LeadUpdatedPayload,
  LindaCampaignTelemetryPayload,
  LindaConnectionStatePayload,
  LindaHotLeadEscalationPayload,
  LindaMessagePayload,
  MetaHandoffPayload,
  MetaMessagePayload,
  MetaStatusPayload,
  SocketLike,
};

const log = createLogger('SocketServer');
const require = createRequire(import.meta.url);

function createNoopIo(): IoLike {
  return {
    to: () => ({ emit: () => undefined }),
    use: () => undefined,
    on: () => undefined,
    close: () => undefined,
    sockets: { sockets: new Map<string, unknown>() },
  };
}

export class SocketServer {
  private io: IoLike;

  constructor(httpServer: HttpServer) {
    const allowedOrigins = buildAllowedCorsOrigins(CORS_ORIGINS, process.env.NODE_ENV);
    try {
      const socketIoModule = require('socket.io') as {
        Server: new (server: HttpServer, options: Record<string, unknown>) => IoLike;
      };
      this.io = new socketIoModule.Server(httpServer, {
        cors: {
          origin: (
            origin: string | undefined,
            callback: (err: Error | null, allow?: boolean) => void,
          ) => {
            if (
              isCorsOriginAllowed(origin ?? undefined, allowedOrigins, null, process.env.NODE_ENV)
            ) {
              callback(null, true);
              return;
            }
            callback(new Error('Socket.io CORS: origin not allowed'));
          },
          credentials: true,
          allowedHeaders: ['Authorization', 'Content-Type', 'X-Requested-With'],
        },
        transports: ['polling', 'websocket'],
        pingTimeout: 20_000,
        pingInterval: 10_000,
      });
    } catch {
      this.io = createNoopIo();
      log.warn('socket.io package not available; running with no-op realtime server');
    }

    this.setupAuthentication();
    this.setupConnectionHandlers();
    whatsappPairingService.setSocketEmitter({
      emit: (event, payload) => {
        this.io.to(CRM_ROOM).emit(event, payload);
      },
    });

    log.info('Socket.io server initialised');
  }

  private setupAuthentication(): void {
    this.io.use((socket: SocketLike, next: (error?: Error) => void) => {
      const auth = evaluateHandshakeAuth(socket.handshake);
      socket.data.user = auth.user;
      socket.data.userId = auth.user?.id ?? null;
      socket.data.role = auth.user?.role ?? null;
      socket.data.userRole = auth.user?.role ?? null;
      socket.data.departmentId = auth.user?.departmentId ?? 'default';
      socket.data.isFleetAdmin = auth.isFleetAdmin;
      next();
    });
  }

  private setupConnectionHandlers(): void {
    this.io.on('connection', (socket: SocketLike) => {
      const user = (socket.data.user as SocketJwtClaims | null | undefined) ?? null;
      const isFleetAdmin = socket.data.isFleetAdmin === true;

      if (user?.id) {
        socket.join(`user:${user.id}`);
        socket.join(`notification:${user.id}`);
        if (user.role) {
          socket.join(`role:${user.role}`);
        }
        socket.join(CRM_ROOM);

        if (isFleetAdmin) {
          socket.join(ADMIN_FLEET_ROOM);
        }

        // Replay active QR / pairing codes only for authenticated CRM/admin sockets
        for (const entry of whatsappPairingService.getReplayCache()) {
          if (entry.qr) {
            socket.emit('linda:qr', {
              phoneDigits: entry.phoneDigits,
              phone: entry.phone,
              qr: entry.qr,
              expiresInSeconds: 20,
            });
          }
          if (entry.pairingCode) {
            socket.emit('linda:pairing-code', {
              phoneDigits: entry.phoneDigits,
              phone: entry.phone,
              pairingCode: entry.pairingCode,
            });
          }
        }

        log.info(
          `Socket connected: ${user.email ?? user.id} (${user.id}) — rooms: user:${user.id}, role:${user.role}, ${CRM_ROOM}${isFleetAdmin ? `, ${ADMIN_FLEET_ROOM}` : ''}`,
        );

        this.io.to(CRM_ROOM).emit('agent:presence', {
          agentId: user.id,
          email: user.email ?? '',
          online: true,
          timestamp: new Date(),
        } satisfies AgentPresencePayload);

        socket.on('disconnect', () => {
          this.io.to(CRM_ROOM).emit('agent:presence', {
            agentId: user.id,
            email: user.email ?? '',
            online: false,
            timestamp: new Date(),
          } satisfies AgentPresencePayload);
          log.debug(`Socket disconnected: ${user.email ?? user.id}`);
        });
      }

      socket.on('ping', () => {
        socket.emit('pong', { timestamp: new Date() });
      });
    });
  }

  emitToAdminFleet(event: string, payload: unknown): void {
    const safePayload = scrubAdminFleetPayload(payload);
    this.io.to(ADMIN_FLEET_ROOM).emit(event, safePayload);
  }

  emit(event: string, payload: unknown): void {
    this.emitToAdminFleet(event, payload);
  }

  emitMetaMessage(payload: MetaMessagePayload): void {
    this.io.to(CRM_ROOM).emit('whatsapp:meta:message', payload);
  }

  emitMetaStatus(payload: MetaStatusPayload): void {
    this.io.to(CRM_ROOM).emit('whatsapp:meta:status', payload);
  }

  emitMetaHandoff(payload: MetaHandoffPayload): void {
    this.io.to(CRM_ROOM).emit('whatsapp:meta:handoff', payload);
  }

  emitLindaMessage(payload: LindaMessagePayload): void {
    this.io.to(CRM_ROOM).emit('whatsapp:linda:message', payload);
  }

  emitLindaCampaignTelemetry(payload: LindaCampaignTelemetryPayload): void {
    this.io.to(CRM_ROOM).emit('whatsapp:linda:campaign', payload);
  }

  emitLindaHotLead(payload: LindaHotLeadEscalationPayload): void {
    this.io.to(CRM_ROOM).emit('whatsapp:linda:hot_lead', payload);
  }

  emitLindaConnectionState(payload: LindaConnectionStatePayload): void {
    this.io.to(CRM_ROOM).emit('whatsapp:linda:connection_state', payload);
  }

  emitNotification(userId: string, payload: CrmNotificationPayload): void {
    this.io.to(`notification:${userId}`).emit('notification:new', payload);
  }

  emitLeadUpdated(payload: LeadUpdatedPayload): void {
    this.io.to(CRM_ROOM).emit('lead:updated', payload);
  }

  emitConversationUpdated(payload: ConversationUpdatedPayload): void {
    this.io.to(CRM_ROOM).emit('conversation:updated', payload);
  }

  getIO(): IoLike {
    return this.io;
  }

  getConnectedCount(): number {
    return this.io.sockets.sockets.size;
  }
}

let _instance: SocketServer | null = null;

export function createSocketServer(httpServer: HttpServer): SocketServer {
  if (_instance) {
    log.warn('createSocketServer called more than once — reusing existing instance');
    return _instance;
  }
  _instance = new SocketServer(httpServer);
  return _instance;
}

export function getSocketServer(): SocketServer | null {
  return _instance;
}
