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
