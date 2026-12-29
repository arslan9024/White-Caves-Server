import { describe, it, expect, vi } from 'vitest';

vi.mock('../google/googleSheetsLogger.js', () => ({
  appendCampaignOutboundRow: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../whatsapp/lindaMultiSimPool.js', () => ({
  lindaMultiSimPool: {
    getPrimaryAccount: vi.fn().mockReturnValue({ displayName: 'Primary Master', phoneNumber: '+971505760056' }),
    getEngineForAccount: vi.fn().mockReturnValue({ isConnected: () => true, sendMessage: vi.fn().mockResolvedValue(true) }),
  },
}));
vi.mock('../whatsapp/fleet/fleetRolePolicy.service.js', () => ({
  fleetRolePolicyService: {
    canDispatchWithFeature: vi.fn().mockResolvedValue({ allowed: true }),
    isSimUnderReviewSync: vi.fn().mockReturnValue(false),
  },
}));
import {
  extractContactsFromText,
  parseLeadsFromPartnerChat,
  normalizePhone,
} from './ninaAgentIntelExtractor.fp';
import { NinaPartnerIntelService } from './NinaPartnerIntelService';

describe('Nina Partner Agent Conversation & Lead Analyzer', () => {
  it('extracts multiple emails and UAE phone numbers accurately from unstructured text', () => {
    const raw = `
      Hi Arslan bhai, here are direct owner numbers:
      1. Landlord Pacifica 3BR: tariq.dxb@gmail.com / 0501234567
      2. Seller Vardon 4BR: ahmed_owner@yahoo.com and +971554206562
      3. Another owner mobile: 058-9969886
    `;

    const { emails, phones } = extractContactsFromText(raw);

    expect(emails).toContain('tariq.dxb@gmail.com');
    expect(emails).toContain('ahmed_owner@yahoo.com');
    expect(phones).toContain('+971501234567');
    expect(phones).toContain('+971554206562');
    expect(phones).toContain('+971589969886');
  });

  it('classifies conversational lead categories: landlord, seller, tenant, buyer', () => {
    const messages = [
      {
        sender: 'Agent Imran',
        text: 'Owner for rent in Damac hills 2 Pacifica 3 bed: owner1@gmail.com 0501112233',
      },
      {
        sender: 'Agent Imran',
        text: 'Direct seller unit 4 bedroom in Camellia DH2 price 1.8M: seller@properties.ae 0558889900',
      },
      {
        sender: 'Agent Imran',
        text: 'Client looking for 3BR rent tenant budget 90k: tenant1@test.com 0523334455',
      },
    ];

    const result = parseLeadsFromPartnerChat(messages, 'Agent Imran', '+971554206562');

    expect(result.totalMessagesAnalyzed).toBe(3);
    expect(result.extractedLeads.length).toBe(3);
    expect(result.coHuntingSummary.landlordsFound).toBe(1);
    expect(result.coHuntingSummary.sellersFound).toBe(1);
    expect(result.coHuntingSummary.tenantsFound).toBe(1);
  });

  it('ingests extracted leads and launches cross-channel campaign dispatch', async () => {
    const mockPrisma = {
      partnerAgent: {
        upsert: vi.fn().mockResolvedValue({ id: 'partner_imran_1' }),
      },
      lead: {
        create: vi.fn().mockResolvedValue({ id: 'lead_auto_1' }),
      },
      taskNodeRecord: {
        create: vi.fn().mockResolvedValue({ id: 'task_cohunt_1' }),
      },
    } as any;

    const service = new NinaPartnerIntelService(mockPrisma);
    const analysis = service.analyzePartnerMessages(
      [
        {
          text: 'Arslan, here is landlord for 3BR DH2 Pacifica: 0501234567 landlord@gmail.com',
        },
      ],
      'Agent Imran',
      '+971554206562'
    );

    const ingestRes = await service.ingestExtractedLeads(analysis);
    expect(ingestRes.ingestedCount).toBe(1);
    expect(mockPrisma.partnerAgent.upsert).toHaveBeenCalled();
    expect(mockPrisma.taskNodeRecord.create).toHaveBeenCalled();

    const dispatchRes = await service.launchCrossChannelInventoryCampaign(
      analysis.extractedLeads,
      'Agent Imran',
      '971589969886'
    );
    expect(dispatchRes.totalLeads).toBe(1);
    expect(dispatchRes.whatsappQueued).toBe(1);
    expect(dispatchRes.emailsQueued).toBe(1);
  }, 15000);

  it('deduplicates repeated owner phone/email forwards instead of creating duplicate CRM leads', async () => {
    const mockPrisma = {
      partnerAgent: {
        upsert: vi.fn().mockResolvedValue({ id: 'partner_imran_1' }),
      },
      lead: {
        findFirst: vi.fn().mockResolvedValue({ id: 'existing_lead_99' }),
        create: vi.fn(),
      },
      taskNodeRecord: {
        create: vi.fn().mockResolvedValue({ id: 'task_dedup_1' }),
      },
    } as any;

    const service = new NinaPartnerIntelService(mockPrisma);
    const analysis = service.analyzePartnerMessages(
      [{ text: 'Landlord DH2 Pacifica 3BR: 0527530364' }],
      'Agent Imran',
      '+971554206562'
    );

    const res = await service.ingestExtractedLeads(analysis);
    expect(res.ingestedCount).toBe(1);
    expect(res.leadIds).toEqual(['existing_lead_99']);
    expect(mockPrisma.lead.findFirst).toHaveBeenCalledTimes(1);
    expect(mockPrisma.lead.create).not.toHaveBeenCalled();
  });
});
