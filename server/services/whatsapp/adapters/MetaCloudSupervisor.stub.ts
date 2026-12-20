/**
 * @file server/services/whatsapp/adapters/MetaCloudSupervisor.stub.ts
 * @description Decoupled transport adapter stub for future Meta Cloud API supervisor.
 * @governance AEG-042 (< 350 lines), AEG-046 (OOP Adapter Stub)
 */

import type {
  IWhatsAppTransportAdapter,
  WhatsAppTransportHealth,
} from './IWhatsAppTransportAdapter.js';

export class MetaCloudSupervisorStub implements IWhatsAppTransportAdapter {
  public readonly transportType = 'META_CLOUD' as const;
  public readonly supervisorName = 'MetaCloudSupervisor (Stub)';

  public async initialize(_clientId: string): Promise<void> {
    throw new Error('MetaCloudSupervisor is a decoupled stub and not enabled in this wave.');
  }

  public async disconnect(_clientId: string): Promise<void> {
    return;
  }

  public async sendMessage(
    _clientId: string,
    _recipient: string,
    _text: string,
  ): Promise<{ messageId: string }> {
    throw new Error('MetaCloudSupervisor.sendMessage is not enabled.');
  }

  public async requestPairingCode(_clientId: string, _phoneNumber: string): Promise<string> {
    throw new Error('MetaCloudSupervisor uses WABA webhooks and does not require 8-digit pairing.');
  }

  public async checkHeartbeat(_clientId: string): Promise<boolean> {
    return false;
  }

  public getHealth(clientId: string): WhatsAppTransportHealth {
    return {
      clientId,
      transport: this.transportType,
      status: 'DISCONNECTED',
      lastHeartbeatAt: null,
      restartCount: 0,
      lastDisconnectReason: 'STUB_NOT_ENABLED',
    };
  }
}
