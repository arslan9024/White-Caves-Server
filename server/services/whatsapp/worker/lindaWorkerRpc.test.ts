import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockGetStatus, mockSyncMasterChats } = vi.hoisted(() => ({
  mockGetStatus: vi.fn().mockReturnValue({ connected: true, status: 'CONNECTED' }),
  mockSyncMasterChats: vi.fn().mockResolvedValue([{ id: 'chat-1', name: 'Test Chat' }]),
}));

vi.mock('../masterInboxBridge.service.js', () => ({
  masterInboxBridge: {
    getStatus: mockGetStatus,
    syncMasterChats: mockSyncMasterChats,
    syncChatMessages: vi.fn(),
    sendMessage: vi.fn(),
    downloadMedia: vi.fn(),
  },
}));

vi.mock('../WhatsAppEngine.js', () => ({
  getWhatsAppEngine: vi.fn().mockReturnValue({ getClientId: () => 'test', on: vi.fn() }),
}));

vi.mock('../engine/whatsAppEngineRegistry.js', () => ({
  getAllWhatsAppEngines: vi.fn().mockReturnValue([]),
  shutdownAllWhatsAppEngines: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../engine/whatsAppEngineCore.js', () => ({
  WhatsAppEngine: vi.fn(),
  getWhatsAppEngine: vi.fn().mockReturnValue({ getClientId: () => 'test', on: vi.fn() }),
  getAllWhatsAppEngines: vi.fn().mockReturnValue([]),
  shutdownAllWhatsAppEngines: vi.fn().mockResolvedValue(undefined),
}));

import { handleRpc } from './lindaSessionWorker.js';

describe('lindaSessionWorker handleRpc', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('handles master_status RPC action', async () => {
    const res = await handleRpc({ action: 'master_status' });
    expect(mockGetStatus).toHaveBeenCalledTimes(1);
    expect(res).toEqual({ connected: true, status: 'CONNECTED' });
  });

  it('handles master_chats RPC action with type fallback and trimming', async () => {
    const res = await handleRpc({ type: ' master_chats ', limit: 25 });
    expect(mockSyncMasterChats).toHaveBeenCalledWith(25);
    expect(res).toEqual([{ id: 'chat-1', name: 'Test Chat' }]);
  });

  it('includes received object keys in unknown action error', async () => {
    await expect(handleRpc({ foo: 'bar', baz: 1 })).rejects.toThrow(
      'Unknown worker RPC action: "" (keys: foo,baz)'
    );
  });
});
