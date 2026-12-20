/**
 * @file server/services/whatsapp/adapters/IWhatsAppTransportAdapter.ts
 * @description Transport-agnostic adapter contract for WhatsApp fleet supervisors.
 * Linda runs WWEBJS; Baileys and Meta Cloud API plug in via this interface.
 * @governance AEG-042 (< 350 lines), AEG-046 (OOP/FP Interface Contract)
 */

export type WhatsAppTransportType = 'WWEBJS' | 'BAILEYS' | 'META_CLOUD';

export type WhatsAppTransportStatus =
  | 'INITIALIZING'
  | 'PAIRING'
  | 'NEEDS_PAIRING'
  | 'READY'
  | 'DISCONNECTED'
  | 'RATE_LIMITED';

export interface WhatsAppTransportHealth {
  readonly clientId: string;
  readonly transport: WhatsAppTransportType;
  readonly status: WhatsAppTransportStatus;
  readonly lastHeartbeatAt: string | null;
  readonly restartCount: number;
  readonly lastDisconnectReason: string | null;
}

export interface IWhatsAppTransportAdapter {
  readonly transportType: WhatsAppTransportType;
  readonly supervisorName: string;
  initialize(clientId: string): Promise<void>;
  disconnect(clientId: string): Promise<void>;
  sendMessage(clientId: string, recipient: string, text: string): Promise<{ messageId: string }>;
  requestPairingCode(clientId: string, phoneNumber: string): Promise<string>;
  checkHeartbeat(clientId: string): Promise<boolean>;
  getHealth(clientId: string): WhatsAppTransportHealth;
}
