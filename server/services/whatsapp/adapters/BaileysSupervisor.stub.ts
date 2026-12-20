/**
 * @file server/services/whatsapp/adapters/BaileysSupervisor.stub.ts
 * @description Decoupled transport adapter stub for future Baileys AI supervisor.
 * @governance AEG-042 (< 350 lines), AEG-046 (OOP Adapter Stub)
 */

import type {
  IWhatsAppTransportAdapter,
  WhatsAppTransportHealth,
} from './IWhatsAppTransportAdapter.js';

export class BaileysSupervisorStub implements IWhatsAppTransportAdapter {
  public readonly transportType = 'BAILEYS' as const;
  public readonly supervisorName = 'BaileysSupervisor (Stub)';

  public async initialize(_clientId: string): Promise<void> {
    throw new Error('BaileysSupervisor is a decoupled stub and not enabled in this wave.');
  }

  public async disconnect(_clientId: string): Promise<void> {
    return;
  }

  public async sendMessage(
    _clientId: string,
    _recipient: string,
    _text: string,
  ): Promise<{ messageId: string }> {
    throw new Error('BaileysSupervisor.sendMessage is not enabled.');
  }

  public async requestPairingCode(_clientId: string, _phoneNumber: string): Promise<string> {
    throw new Error('BaileysSupervisor.requestPairingCode is not enabled.');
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
