import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockLeadCreate } = vi.hoisted(() => ({
  mockLeadCreate: vi.fn(),
}));

vi.mock('../../database.js', () => {
  const mockDb = {
    lead: {
      create: mockLeadCreate,
      findFirst: vi.fn().mockResolvedValue(null),
    },
  };
  return {
    default: mockDb,
    prisma: mockDb,
  };
});

vi.mock('./mdWhatsAppKeypadBridge.js', () => ({
  handleMdWhatsAppCommand: vi.fn().mockResolvedValue(false),
}));

import { routeInboundTenantViewingInquiry } from './dh2TenantViewingRouter.js';
import { handleInboundWhatsAppMessage } from './lindaInboundHandler.js';

describe('MD_BRIDGE & @lid Lead.create isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('makes 0 calls to prisma.lead.create for unknown inbound message on MD_BRIDGE', async () => {
    const mockPool = {
      getEngineForAccount: vi.fn().mockReturnValue({}),
      getAccountById: vi.fn(),
    };
    const masterAccount = {
      id: 'master-1',
      phoneNumber: '+971505760056',
      role: 'master',
      simTier: 'PRIMARY_MASTER_CLOSER',
      sessionType: 'master',
    };

    const result = await handleInboundWhatsAppMessage.call(
      mockPool as never,
      masterAccount as never,
      '199549180231765@lid',
      'Hello from NexAura Education about Master degree',
      '199549180231765',
    );

    expect(result).toEqual({ handledByMdBridge: true, isolatedMasterSession: true });
    expect(mockLeadCreate).not.toHaveBeenCalled();
  });

  it('blocks raw 14+ digit @lid identifiers from creating CRM leads in dh2TenantViewingRouter', async () => {
    const res = await routeInboundTenantViewingInquiry({
      fromPhone: '199549180231765@lid',
      message: 'I want to view a 3BR villa in Damac Hills 2',
    });

    expect(res.routed).toBe(false);
    expect(res.reason).toContain('Blocked raw @lid');
    expect(mockLeadCreate).not.toHaveBeenCalled();
  });
});
