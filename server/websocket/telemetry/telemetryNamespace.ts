import type { Server as SocketIOServer, Namespace } from 'socket.io';

export type TelemetrySeverity = 'INFO' | 'WARN' | 'ERROR' | 'GUARDRAIL';
export type TelemetryChannel =
  | 'All Logs'
  | 'WhatsApp Engine'
  | 'DH2 Campaign Queue'
  | 'AI Guardrails';

export interface TelemetryLogEvent {
  id: string;
  timestamp: string;
  severity: TelemetrySeverity;
  channel: TelemetryChannel;
  message: string;
  payload?: Record<string, unknown>;
}

export interface CampaignProgressEvent {
  campaignId: string;
  total: number;
  sent: number;
  remaining: number;
  etaSeconds: number;
  paused: boolean;
}

export interface WhatsAppHealthEvent {
  connectedSims: number;
  totalSims: number;
  circuitBreakerOpen: boolean;
  status: 'CONNECTED' | 'DEGRADED' | 'DISCONNECTED';
}

const MAX_RECENT_LOGS = 100;
let telemetryNamespace: Namespace | null = null;
const recentLogs: TelemetryLogEvent[] = [];

function recordTelemetryLog(event: TelemetryLogEvent): void {
  recentLogs.push(event);
  if (recentLogs.length > MAX_RECENT_LOGS) {
    recentLogs.splice(0, recentLogs.length - MAX_RECENT_LOGS);
  }
}

export function registerTelemetryNamespace(io: SocketIOServer): Namespace {
  const ns = io.of('/telemetry');
  telemetryNamespace = ns;

  ns.on('connection', (socket: any) => {
    socket.emit('telemetry:heartbeat', {
      node: 'AICC-Sanctum',
      status: 'ONLINE',
      timestamp: new Date().toISOString(),
    });
    if (recentLogs.length > 0) {
      socket.emit('telemetry:history', recentLogs);
    }
  });

  return ns;
}

export function emitTelemetryLog(
  severity: TelemetrySeverity,
  channel: TelemetryChannel,
  message: string,
  payload?: Record<string, unknown>
): void {
  const event: TelemetryLogEvent = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    severity,
    channel,
    message,
    payload,
  };
  recordTelemetryLog(event);
  if (!telemetryNamespace) return;
  telemetryNamespace.emit('telemetry:log', event);
}

export function emitCampaignProgress(progress: CampaignProgressEvent): void {
  if (!telemetryNamespace) return;
  telemetryNamespace.emit('telemetry:campaign', progress);
}

export function emitWhatsAppHealth(health: WhatsAppHealthEvent): void {
  if (!telemetryNamespace) return;
  telemetryNamespace.emit('telemetry:whatsapp', health);
}

export interface CampaignStatsTelemetryEvent {
  campaignId: string;
  sent: number;
  delivered: number;
  replied: number;
  failed: number;
  nextSendEtaSeconds?: number;
  timestamp: string;
}

export interface InboundFeedTelemetryEvent {
  id: string;
  from: string;
  body: string;
  simPhone?: string;
  classification?: string;
  tag?: string;
  priority?: 'HIGH' | 'NORMAL';
  timestamp: string;
}

export function emitStatsCampaign(stats: CampaignStatsTelemetryEvent): void {
  if (!telemetryNamespace) return;
  telemetryNamespace.emit('stats:campaign', stats);
}

export function emitFeedInbound(feed: InboundFeedTelemetryEvent): void {
  if (!telemetryNamespace) return;
  telemetryNamespace.emit('feed:inbound', feed);
}

export function emitHotSellerInboundEvent(
  feed: Omit<InboundFeedTelemetryEvent, 'tag' | 'priority'>
): void {
  emitFeedInbound({
    ...feed,
    tag: 'HOT_SELLER',
    priority: 'HIGH',
  });
}

export function emitLogOutput(
  severity: TelemetrySeverity,
  channel: TelemetryChannel,
  message: string,
  payload?: Record<string, unknown>
): void {
  const event: TelemetryLogEvent = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    severity,
    channel,
    message,
    payload,
  };
  recordTelemetryLog(event);
  if (!telemetryNamespace) return;
  telemetryNamespace.emit('log:output', event);
  telemetryNamespace.emit('telemetry:log', event);
}
