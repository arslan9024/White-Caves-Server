export interface SocketLike {
  id: string;
  handshake: {
    auth?: { token?: unknown };
    headers?: { authorization?: unknown };
  };
  data: Record<string, unknown>;
  join: (room: string) => void;
  on: (event: string, handler: (...args: unknown[]) => void) => void;
  emit: (event: string, payload?: unknown) => void;
}

export interface IoLike {
  to: (room: string) => { emit: (event: string, payload?: unknown) => void };
  emit?: (event: string, payload?: unknown) => void;
  use: (handler: (socket: SocketLike, next: (error?: Error) => void) => void) => void;
  on: (event: string, handler: (socket: SocketLike) => void) => void;
  close?: () => void;
  sockets: { sockets: Map<string, unknown> };
}

export interface MetaHandoffPayload {
  conversationId: string;
  leadId?: string;
  customerPhone: string;
  customerName?: string;
  reason: string;
  contextPacket?: Record<string, unknown>;
}

export interface LindaConnectionStatePayload {
  account: string;
  status: 'connected' | 'disconnected' | 'reconnecting' | 'error';
  isConnected: boolean;
  timestamp: number;
}

/** Fired when a message arrives via Meta Business API (Nadia / Nina pipeline) */
export interface MetaMessagePayload {
  id: string;
  conversationId: string;
  leadId?: string;
  from: string;
  content: string;
  type: string;
  timestamp: Date;
  nlp?: { intent?: string; score?: number };
}

/** Fired when Meta reports a delivery/read/failed status update */
export interface MetaStatusPayload {
  messageId: string;
  dbId?: string;
  status: string;
  timestamp: Date;
  recipientId?: string;
  errors?: unknown[];
}

/** Fired when a message arrives via Linda (whatsapp-web.js LocalAuth channel) */
export interface LindaMessagePayload {
  id: string;
  from: string;
  body: string;
  timestamp: Date;
  hasMedia: boolean;
  type: string;
}

/** Fired when Vardon / Linda campaign batch progress updates in real time */
export interface LindaCampaignTelemetryPayload {
  campaignId?: string;
  campaignName: string;
  status: string;
  totalDispatched: number;
  skipped: number;
  dailyTarget: number;
  poolStatus?: Record<string, unknown>;
  recentLogs?: Array<Record<string, unknown>>;
  timestamp: Date | string;
}

/** Fired when Linda detects a high-intent HOT_LEAD (Seller / Cash Buyer / Owner) */
export interface LindaHotLeadEscalationPayload {
  id: string;
  phone: string;
  name: string;
  category: string;
  project: string;
  unit?: string;
  inquiry: string;
  confidence: number;
  assignedAgent?: string;
  timestamp: Date | string;
}

/** CRM notification pushed to authenticated users */
export interface CrmNotificationPayload {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
}

/** Lead record was created or updated */
export interface LeadUpdatedPayload {
  leadId: string;
  status: string;
  assignedTo?: string;
  score?: number;
  updatedBy?: string;
}

/** Nadia conversation state changed */
export interface ConversationUpdatedPayload {
  conversationId: string;
  status: string;
  assignedAgentId?: string;
  intent?: string;
  leadScore?: number;
}

/** Agent presence change */
export interface AgentPresencePayload {
  agentId: string;
  email: string;
  online: boolean;
  timestamp: Date;
}
