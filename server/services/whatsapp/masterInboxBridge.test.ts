import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetAllWhatsAppEngines = vi.fn();
const mockCallWorkerRpc = vi.fn();
const mockIsIsolatedWorkerMode = vi.fn();

vi.mock('./engine/whatsAppEngineRegistry.js', () => ({
  getAllWhatsAppEngines: () => mockGetAllWhatsAppEngines(),
}));

vi.mock('./worker/lindaWorkerBridge.js', () => ({
  callWorkerRpc: (...args: unknown[]) => mockCallWorkerRpc(...args),
  isIsolatedWorkerMode: () => mockIsIsolatedWorkerMode(),
}));

vi.mock('../socketServer.js', () => ({
  getSocketServer: () => null,
}));

import { MasterInboxBridgeService } from './masterInboxBridge.service.js';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';

describe('MasterInboxBridgeService', () => {
  let service: MasterInboxBridgeService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new MasterInboxBridgeService();
    mockIsIsolatedWorkerMode.mockReturnValue(false);
  });

  it('returns DISCONNECTED when no engines are registered', async () => {
    mockGetAllWhatsAppEngines.mockReturnValue([]);
    const status = await service.getStatus();
    expect(status.connectionState).toBe('DISCONNECTED');
    expect(status.phoneNumber).toBeNull();
  });

  it('returns [] from syncMasterChats when engine is not connected (prevents pupPage undefined crash)', async () => {
    mockGetAllWhatsAppEngines.mockReturnValue([
      {
        clientId: FLEET_MASTER_PHONE_DIGITS,
        isConnected: () => false,
        qrCode: 'qr-data',
        client: {
          getChats: vi.fn().mockRejectedValue(new Error('Cannot read properties of undefined (reading getChats)')),
        },
      },
    ]);
    const chats = await service.syncMasterChats(20);
    expect(chats).toEqual([]);
  });

  it('preserves client `this` binding when calling getChats, getChatById, and sendMessage', async () => {
    const mockChat = {
      id: { _serialized: '971505760056@c.us' },
      name: 'Arslan',
      timestamp: 1700000000,
      fetchMessages: vi.fn(async function (this: unknown) {
        expect(this).toBe(mockChat);
        return [
          {
            id: { _serialized: 'msg-1' },
            from: '971505760056@c.us',
            to: '971500000000@c.us',
            body: 'Hello',
            timestamp: 1700000000,
            fromMe: false,
          },
        ];
      }),
      sendSeen: vi.fn(async function (this: unknown) {
        expect(this).toBe(mockChat);
      }),
    };

    const mockClient = {
      info: { wid: { user: FLEET_MASTER_PHONE_DIGITS }, pushname: 'Master', platform: 'smba' },
      getChats: vi.fn(async function (this: unknown) {
        expect(this).toBe(mockClient);
        return [mockChat];
      }),
      getChatById: vi.fn(async function (this: unknown) {
        expect(this).toBe(mockClient);
        return mockChat;
      }),
      sendMessage: vi.fn(async function (this: unknown, to: string, body: string) {
        expect(this).toBe(mockClient);
        return {
          id: { _serialized: 'msg-sent' },
          from: '971505760056@c.us',
          to,
          body,
          timestamp: 1700000001,
          fromMe: true,
        };
      }),
    };

    mockGetAllWhatsAppEngines.mockReturnValue([
      {
        clientId: FLEET_MASTER_PHONE_DIGITS,
        isConnected: () => true,
        client: mockClient,
      },
    ]);

    const status = await service.getStatus();
    expect(status.connectionState).toBe('CONNECTED');
    expect(status.phoneNumber).toBe('+971505760056');

    const chats = await service.syncMasterChats(10);
    expect(chats).toHaveLength(1);

    const msgs = await service.syncChatMessages(FLEET_MASTER_PHONE_DIGITS, 10);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]?.body).toBe('Hello');

    const sent = await service.sendMessage({ chatId: FLEET_MASTER_PHONE_DIGITS, body: 'Test reply' });
    expect(sent.body).toBe('Test reply');
  });
});
