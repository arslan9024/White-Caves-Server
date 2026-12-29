import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestPairingCodeCore } from './whatsAppPairingCore.js';

const mockBridge = vi.hoisted(() => ({
  isIsolatedWorkerMode: vi.fn(() => false),
  callWorkerRpc: vi.fn(),
}));

vi.mock('../worker/lindaWorkerBridge.js', () => mockBridge);

describe('whatsAppPairingCore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBridge.isIsolatedWorkerMode.mockReturnValue(false);
  });

  it('throws if engine is already connected and authenticated', async () => {
    const engine = {
      config: { clientId: '971505110636' },
      sessionActive: true,
      clientAuthenticated: true,
    };
    await expect(requestPairingCodeCore(engine, '+971501234567')).rejects.toThrow(
      'already connected — no pairing needed'
    );
  });

  it('delegates to worker RPC in isolated worker mode', async () => {
    mockBridge.isIsolatedWorkerMode.mockReturnValue(true);
    mockBridge.callWorkerRpc.mockResolvedValue('ABCD-1234');
    const engine = {
      config: { clientId: '971505110636' },
      sessionActive: false,
      clientAuthenticated: false,
    };

    const code = await requestPairingCodeCore(engine, '+971501234567');
    expect(code).toBe('ABCD-1234');
    expect(mockBridge.callWorkerRpc).toHaveBeenCalledWith(
      'requestPairingCode',
      '971505110636',
      { config: engine.config, phoneNumber: '+971501234567' },
      45_000
    );
  });

  it('returns pairing code from local client when ready', async () => {
    const engine = {
      config: { clientId: '971563616136' },
      sessionActive: false,
      clientAuthenticated: false,
      qrCode: 'qr-ready',
      client: {
        pupPage: {},
        requestPairingCode: vi.fn().mockResolvedValue('WXYZ-9876'),
      },
    };

    const code = await requestPairingCodeCore(engine, '+971 50 123 4567');
    expect(code).toBe('WXYZ-9876');
    expect(engine.client.requestPairingCode).toHaveBeenCalledWith('971501234567', true);
  });

  it('surfaces window.require error with QR fallback guidance', async () => {
    const engine = {
      config: { clientId: '971589969886' },
      sessionActive: false,
      clientAuthenticated: false,
      qrCode: 'qr-ready',
      client: {
        pupPage: {},
        requestPairingCode: vi.fn().mockRejectedValue(new Error('window.require is not a function')),
      },
    };

    await expect(requestPairingCodeCore(engine, '+971501234567')).rejects.toThrow(
      'scan the Live QR code instead'
    );
  });

  it('detects WhatsApp rate-limiting ("Too many attempts") from pupPage', async () => {
    const engine = {
      config: { clientId: '971559156636' },
      sessionActive: false,
      clientAuthenticated: false,
      qrCode: 'qr-ready',
      client: {
        pupPage: {
          evaluate: vi.fn().mockResolvedValue(true),
        },
        requestPairingCode: vi.fn().mockRejectedValue(new Error('Evaluation failed')),
      },
    };

    await expect(requestPairingCodeCore(engine, '+971501234567')).rejects.toThrow(
      'WhatsApp rate-limited pairing codes'
    );
  });
});
