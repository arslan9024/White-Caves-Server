export interface WhatsAppMessage {
  id: string;
  from: string;
  to?: string;
  body: string;
  timestamp: Date;
  isFromMe: boolean;
  /** Real sender phone digits resolved via getContact() (WhatsApp may send `from` as an opaque @lid id). */
  senderPhone?: string;
  hasMedia: boolean;
  type: 'text' | 'image' | 'document' | 'audio' | 'video';
}

export interface WhatsAppEngineConfig {
  clientId: string;
  authStrategy?: 'LOCAL_AUTH';
  sessionPath?: string;
  headless?: boolean;
  autoRestart?: boolean;
  maxReconnectAttempts?: number;
  reconnectDelay?: number;
  pairWithPhoneNumber?: {
    phoneNumber: string;
    showNotification?: boolean;
    intervalMs?: number;
  };
}

import type { EventEmitter } from 'events';

export enum WhatsAppEngineStatus {
  DISCONNECTED = 'DISCONNECTED',
  AUTHENTICATING = 'AUTHENTICATING',
  READY = 'READY',
  RECONNECTING = 'RECONNECTING',
  PAIRING_REQUIRED = 'PAIRING_REQUIRED',
  UNPAIRED = 'UNPAIRED',
  ERROR = 'ERROR',
}

export interface WhatsAppEngineStats {
  status: WhatsAppEngineStatus;
  isConnected: boolean;
  queuedMessages: number;
  reconnectAttempts: number;
  messagesSent: number;
  messagesReceived: number;
}

export interface WhatsAppChatSummary {
  id: string;
  name: string;
  unreadCount: number;
  lastMessage?: string;
}

export interface WhatsAppBroadcastResult {
  phone: string;
  messageId?: string;
  error?: string;
}

export interface WhatsAppMessageSentEvent {
  to: string;
  message: string;
  messageId: string;
  timestamp: Date;
}

export interface WhatsAppEngineCore extends EventEmitter {
  isHardwareConnected(): boolean;
  initialize(): Promise<void>;
  requestPairingCode(phoneNumber: string): Promise<string>;
  sendMessage(phoneNumber: string, message: string): Promise<string>;
  broadcastMessage(phoneNumbers: string[], message: string): Promise<WhatsAppBroadcastResult[]>;
  getMessageQueue(): WhatsAppMessage[];
  getConversations(): Promise<WhatsAppChatSummary[]>;
  getConversationHistory(phoneNumber: string, limit?: number): Promise<WhatsAppMessage[]>;
  getQRCode(): string | null;
  disconnect(): Promise<void>;
  getStatus(): WhatsAppEngineStatus;
  isConnected(): boolean;
  getStats(): WhatsAppEngineStats;
}
