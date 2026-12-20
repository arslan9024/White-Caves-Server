import { Server as HTTPServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { JWT_SECRET, CORS_ORIGINS } from '../config/env.js';
import { buildAllowedCorsOrigins, isCorsOriginAllowed } from '../config/cors.js';
import { registerTelemetryNamespace } from './telemetry/telemetryNamespace.js';

interface UserKPI {
  userId: string;
  leadsToday: number;
  leadsThisWeek: number;
  closedDealsThisMonth: number;
  totalRevenue: number;
  conversionRate: number;
  averageDealSize: number;
  followUpsPending: number;
  timestamp: Date;
}

interface RoomData {
  userRole: string;
  departmentId: string;
  timestamp: Date;
  activeUsers: Set<string>;
}

export class RealtimeService {
  private io: SocketIOServer;
  private userRooms: Map<string, string[]> = new Map();
  private roomUsers: Map<string, Set<string>> = new Map();
  private lastKPIUpdate: Map<string, UserKPI> = new Map();
  private updateInterval: NodeJS.Timeout | null = null;

  constructor(httpServer: HTTPServer, options?: { existingIo?: SocketIOServer }) {
    if (options?.existingIo) {
      this.io = options.existingIo;
    } else {
      // Share the HTTP CORS allowlist (env CORS_ORIGIN + static/tunnel/preview
      // origins from server/config/cors.ts) instead of a single CLIENT_URL.
      const allowedOrigins = buildAllowedCorsOrigins(CORS_ORIGINS, process.env.NODE_ENV);

      this.io = new SocketIOServer(httpServer, {
        cors: {
          origin: (origin: any, callback: any) => {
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
        transports: ['websocket', 'polling'],
      });

      this.setupMiddleware();
    }

    this.setupConnectionHandlers();
    this.startKPIBroadcast();
  }

  private setupMiddleware(): void {
    this.io.use((socket: any, next: any) => {
      const token = socket.handshake.auth.token as string | undefined;

      if (!token) {
        return next(new Error('Authentication token required'));
      }

      try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload;
        const userId = decoded.sub || decoded.id;
        if (!userId) {
          return next(new Error('Invalid token'));
        }
        (socket.data as Record<string, unknown>).userId = userId;
        (socket.data as Record<string, unknown>).userRole = decoded.role || 'user';
        (socket.data as Record<string, unknown>).departmentId = decoded.departmentId || 'default';
        next();
      } catch (error: any) {
        next(new Error('Invalid token'));
      }
    });
  }

  private setupConnectionHandlers(): void {
    this.io.on('connection', (socket: Socket) => {
      if (!socket.data?.userId) return;
      const userId = socket.data.userId as string;
      const userRole = (socket.data.userRole as string) || (socket.data.role as string) || 'user';
      const departmentId = (socket.data.departmentId as string) || 'default';

      // Join user to their personal room
      socket.join(`user:${userId}`);
      socket.join(`role:${userRole}`);
      socket.join(`department:${departmentId}`);

      // Track user in rooms
      if (!this.userRooms.has(userId)) {
        this.userRooms.set(userId, []);
      }
      const rooms = this.userRooms.get(userId)!;
      rooms.push(`user:${userId}`, `role:${userRole}`, `department:${departmentId}`);

      // Track active users in rooms
      rooms.forEach((room: any) => {
        if (!this.roomUsers.has(room)) {
          this.roomUsers.set(room, new Set());
        }
        this.roomUsers.get(room)!.add(userId);
      });

      // Broadcast presence
      this.broadcastPresence(departmentId);

      // Handle subscriptions
      socket.on('subscribe:kpi', () => {
        socket.join(`kpi:${departmentId}`);
      });

      socket.on('subscribe:activity', () => {
        socket.join(`activity:${departmentId}`);
      });

      socket.on('subscribe:comments', (entityId: string) => {
        if (typeof entityId !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(entityId)) return;
        socket.join(`comments:${entityId}`);
      });

      // Handle disconnection
      socket.on('disconnect', () => {
        this.handleDisconnect(userId, rooms);
      });

      socket.emit('connected', {
        userId,
        userRole,
        departmentId,
        timestamp: new Date(),
      });
    });
  }

  private handleDisconnect(userId: string, rooms: string[]): void {
    rooms.forEach((room: any) => {
      const roomUserSet = this.roomUsers.get(room);
      if (roomUserSet) {
        roomUserSet.delete(userId);
        if (roomUserSet.size === 0) {
          this.roomUsers.delete(room);
        }
      }
    });

    this.userRooms.delete(userId);

    // Broadcast offline status
    if (rooms.length > 0) {
      const deptRoom = rooms.find((r: any) => r.startsWith('department:'));
      const departmentId = deptRoom?.split(':')[1] || 'default';
      this.broadcastPresence(departmentId);
    }
  }

  private startKPIBroadcast(): void {
    this.updateInterval = setInterval(() => {
      this.broadcastKPIs();
    }, 30000); // 30 seconds
  }

  private broadcastKPIs(): void {
    // Simulate KPI calculation - in production, query from DB
    const kpiData: Record<string, UserKPI> = {};

    this.lastKPIUpdate.forEach((kpi: any, userId: any) => {
      kpiData[userId] = {
        ...kpi,
        leadsToday: Math.floor(Math.random() * 10) + kpi.leadsToday,
        timestamp: new Date(),
      };
    });

    // Broadcast to all connected clients
    this.io.emit('kpi:update', {
      kpis: kpiData,
      timestamp: new Date(),
      batchSize: Object.keys(kpiData).length,
    });
  }

  private broadcastPresence(departmentId: string): void {
    const room = `department:${departmentId}`;
    const activeUsers = this.roomUsers.get(room)?.size || 0;

    this.io.to(room).emit('presence:update', {
      departmentId,
      activeUsers,
      timestamp: new Date(),
    });
  }

  public updateUserKPI(userId: string, kpi: Partial<UserKPI>): void {
    const existing = this.lastKPIUpdate.get(userId) || {
      userId,
      leadsToday: 0,
      leadsThisWeek: 0,
      closedDealsThisMonth: 0,
      totalRevenue: 0,
      conversionRate: 0,
      averageDealSize: 0,
      followUpsPending: 0,
      timestamp: new Date(),
    };

    const updated = { ...existing, ...kpi, timestamp: new Date() };
    this.lastKPIUpdate.set(userId, updated);

    this.io.to(`user:${userId}`).emit('kpi:personal', updated);
  }

  public broadcastActivity(departmentId: string, activity: Record<string, unknown>): void {
    this.io.to(`activity:${departmentId}`).emit('activity:new', {
      ...activity,
      timestamp: new Date(),
    });
  }

  public broadcastComment(entityId: string, comment: Record<string, unknown>): void {
    this.io.to(`comments:${entityId}`).emit('comment:new', {
      ...comment,
      timestamp: new Date(),
    });
  }

  public getActiveUsers(room: string): number {
    return this.roomUsers.get(room)?.size || 0;
  }

  public stop(): void {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
    }
    this.io.close();
  }
}
