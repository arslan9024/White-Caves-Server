import { describe, it, expect, vi, beforeEach } from 'vitest';
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';

const { mockPrisma } = vi.hoisted(() => {
  const fn = vi.fn;
  return {
    mockPrisma: {
      lindaBroadcastCampaign: {
        findMany: fn(),
        findUnique: fn(),
        create: fn(),
        update: fn(),
      },
    },
  };
});

const mockLinda = {
  getStatus: vi.fn(() => 'READY'),
  initialize: vi.fn(async () => {}),
  isConnected: vi.fn(() => true),
  getStats: vi.fn(() => ({
    status: 'READY',
    isConnected: true,
    queuedMessages: 0,
    reconnectAttempts: 0,
    messagesSent: 0,
    messagesReceived: 0,
  })),
  getQRCode: vi.fn(() => null),
  disconnect: vi.fn(async () => {}),
  sendMessage: vi.fn(async () => 'msg-1'),
  broadcastMessage: vi.fn(async (phones: string[]) =>
    phones.map((p: any) => ({ phone: p, messageId: `m-${p}` }))
  ),
  getMessageQueue: vi.fn(() => []),
  getConversations: vi.fn(async () => []),
  getConversationHistory: vi.fn(async () => []),
};

const mockCheckPhoneSavedInGoraha = vi.fn(async () => ({
  isConfigured: true,
  isCredentialValid: true,
  apiAccessValid: true,
  isSaved: false,
}));

const { mockDispatchLindaCampaign, mockDispatchDueLindaCampaigns } = vi.hoisted(() => {
  return {
    mockDispatchLindaCampaign: vi.fn(async (id: string) => {
      // Simulate the dispatch service checking Prisma
      const campaign = await mockPrisma.lindaBroadcastCampaign.findUnique();
      if (!campaign) {
        const err = new Error('Campaign not found');
        (err as any).statusCode = 404;
        throw err;
      }
      if (campaign.status !== 'scheduled') {
        const err = new Error(`Campaign cannot be dispatched from status: ${campaign.status}`);
        (err as any).statusCode = 409;
        throw err;
      }
      // Simulate the dispatch service calling broadcastMessage
      mockLinda.broadcastMessage(campaign.targetList);
      return {
        id,
        status: 'dispatched',
        messagesSent: campaign.targetList?.length || 0,
      };
    }),
    mockDispatchDueLindaCampaigns: vi.fn(async () => {
      // Simulate dispatching multiple campaigns
      mockLinda.broadcastMessage(['+971501234567']);
      return {
        dispatched: 2,
        successful: 2,
        failed: 0,
      };
    }),
  };
});

vi.mock('../database.js', () => ({ prisma: mockPrisma }));
vi.mock('../config/env.js', async importOriginal => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, LINDA_ENABLED: true };
});
vi.mock('../middleware/rbac.js', () => ({
  requireRole: () => (_req: Request, _res: Response, next: NextFunction) => next(),
  requirePermission: () => (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../services/socketServer.js', () => ({
  getSocketServer: () => ({
    emitLindaMessage: vi.fn(),
    emitLindaCampaignTelemetry: vi.fn(),
    emitLindaHotLead: vi.fn(),
    emitLindaConnectionState: vi.fn(),
  }),
}));
vi.mock('../services/whatsapp/whatsappUtils.js', () => ({
  rateLimiter: {
    canSend: vi.fn(() => ({ allowed: true, retryAfterMs: 0 })),
  },
}));
vi.mock('../services/whatsapp/lindaClient.js', () => ({
  LindaStatus: {
    DISCONNECTED: 'DISCONNECTED',
    AUTHENTICATING: 'AUTHENTICATING',
    READY: 'READY',
    RECONNECTING: 'RECONNECTING',
    ERROR: 'ERROR',
  },
  getLindaClient: () => mockLinda,
}));
vi.mock('../services/whatsapp/gorahaContactCheckService.js', () => ({
  checkPhoneSavedInGoraha: (...args: unknown[]) => mockCheckPhoneSavedInGoraha(...args),
}));
vi.mock('../services/whatsapp/lindaCampaignService.js', () => ({
  dispatchLindaCampaign: mockDispatchLindaCampaign,
  dispatchDueLindaCampaigns: mockDispatchDueLindaCampaigns,
}));

import lindaRoutes from './linda.js';

function createApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as Request & { user?: { id: string; role: string; email: string } }).user = {
      id: 'u-1',
      role: 'owner',
      email: 'owner@whitecaves.ae',
    };
    next();
  });
  app.use('/api/linda', lindaRoutes);
  app.use(
    (err: Error & { statusCode?: number }, _req: Request, res: Response, _next: NextFunction) => {
      res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
  );
  return app;
}

describe('Linda routes — campaign foundation', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockPrisma.lindaBroadcastCampaign.create.mockResolvedValue({
      id: 'camp-1',
      name: 'Weekend Campaign',
      targetList: ['971500000001'],
      messageTemplate: 'Hello {{name}}',
      templateVars: { name: 'Sara' },
      status: 'scheduled',
      scheduledAt: new Date(),
    });

    mockPrisma.lindaBroadcastCampaign.findUnique.mockResolvedValue({
      id: 'camp-1',
      name: 'Weekend Campaign',
      targetList: ['971500000001', '971500000002'],
      messageTemplate: 'Hello {{name}}',
      templateVars: { name: 'Sara' },
      status: 'scheduled',
      scheduledAt: new Date(),
    });

    mockPrisma.lindaBroadcastCampaign.update
      .mockResolvedValueOnce({ id: 'camp-1', status: 'running' })
      .mockResolvedValueOnce({ id: 'camp-1', status: 'completed', sentCount: 2, failedCount: 0 });

    mockPrisma.lindaBroadcastCampaign.findMany.mockResolvedValue([{ id: 'camp-1' }]);
  });

  it('checks whether a phone conversation is saved in Goraha account', async () => {
    mockLinda.getConversationHistory.mockResolvedValueOnce([
      { id: 'h-1', from: '971500000001', body: 'hi' },
    ]);
    mockCheckPhoneSavedInGoraha.mockResolvedValueOnce({
      isConfigured: true,
      isCredentialValid: true,
      apiAccessValid: true,
      isSaved: true,
      matchedContactName: 'Ahmed',
      matchedPhone: '+971500000001',
    });

    const res = await request(createApp()).get(
      '/api/linda/conversations/+971-50-000-0001/goraha-saved'
    );

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.phoneNumber).toBe('971500000001');
    expect(res.body.data.hasLindaConversation).toBe(true);
    expect(res.body.data.isSavedInGoraha).toBe(true);
    expect(res.body.data.conversationSavedToGoraha).toBe(true);
    expect(mockCheckPhoneSavedInGoraha).toHaveBeenCalledWith('971500000001');
  });

  it('returns 400 for invalid phone in goraha-saved check', async () => {
    const res = await request(createApp()).get('/api/linda/conversations/abc/goraha-saved');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(mockCheckPhoneSavedInGoraha).not.toHaveBeenCalled();
  });

  it('does not auto-initialize Linda runtime when checking status', async () => {
    const res = await request(createApp()).get('/api/linda/status');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(mockLinda.getStats).toHaveBeenCalledTimes(1);
    expect(mockLinda.initialize).not.toHaveBeenCalled();
  });

  it('creates a scheduled campaign', async () => {
    const res = await request(createApp())
      .post('/api/linda/campaigns')
      .send({
        name: 'Weekend Campaign',
        targetList: ['+971 50 000 0001'],
        messageTemplate: 'Hello {{name}}',
        templateVars: { name: 'Sara' },
        scheduledAt: new Date().toISOString(),
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(mockPrisma.lindaBroadcastCampaign.create).toHaveBeenCalled();
  });

  it('dispatches a campaign by id', async () => {
    const res = await request(createApp()).post('/api/linda/campaigns/camp-1/dispatch').send({});

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(mockLinda.broadcastMessage).toHaveBeenCalled();
  });

  it('dispatches due scheduled campaigns', async () => {
    const res = await request(createApp()).post('/api/linda/campaigns/dispatch-due').send({});

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('dispatched');
  });

  it('returns 409 when dispatching campaign from non-dispatchable status', async () => {
    mockPrisma.lindaBroadcastCampaign.findUnique.mockResolvedValueOnce({
      id: 'camp-closed',
      name: 'Closed Campaign',
      targetList: ['971500000001'],
      messageTemplate: 'Hello',
      templateVars: null,
      status: 'completed',
      scheduledAt: null,
    });

    const res = await request(createApp())
      .post('/api/linda/campaigns/camp-closed/dispatch')
      .send({});

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toMatch(/cannot be dispatched from status/i);
    expect(mockLinda.broadcastMessage).not.toHaveBeenCalled();
  });

  it('returns 404 when dispatching unknown campaign id', async () => {
    mockPrisma.lindaBroadcastCampaign.findUnique.mockResolvedValueOnce(null);

    const res = await request(createApp())
      .post('/api/linda/campaigns/missing-id/dispatch')
      .send({});

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toMatch(/Campaign not found/i);
  });

  it('serves DH2 warm contacts, sequence templates, audit endpoint, delivery logs & E2E test dispatch', async () => {
    const app = createApp();

    const seqRes = await request(app).get('/api/linda/campaigns/sequences');
    expect(seqRes.status).toBe(200);
    expect(seqRes.body.data.sequences).toHaveProperty('LANDLORD_RETENTION_RENEWAL');
    expect(seqRes.body.data.sequences).toHaveProperty('TENANT_FOLLOWUP');

    const warmRes = await request(app).get('/api/linda/warm-contacts?limit=20');
    expect(warmRes.status).toBe(200);
    expect(warmRes.body.success).toBe(true);
    expect(warmRes.body.data).toHaveProperty('contacts');

    const auditRes = await request(app)
      .post('/api/linda/campaigns/audit-message')
      .send({
        message: 'Hello Ahmed, regarding Unit 343 in Pacifica — book with Arslan Malik at https://whitecaves.ae',
      });
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.passed).toBe(true);
    expect(auditRes.body.data.sanitizedMessage).not.toContain('Unit 343');

    const testRes = await request(app)
      .post('/api/linda/test-dispatch')
      .send({ sequenceKey: 'TENANT_FOLLOWUP', cluster: 'Camelia' });
    expect(testRes.status).toBe(200);
    expect(testRes.body.data.verified).toBe(true);

    const logsRes = await request(app).get('/api/linda/campaigns/delivery-logs');
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.data.total).toBeGreaterThanOrEqual(1);
  });
});
