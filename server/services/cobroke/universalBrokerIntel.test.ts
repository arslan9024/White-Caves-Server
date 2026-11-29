import { describe, it, expect, vi } from 'vitest';
import { UniversalBrokerIntelInterceptor } from './UniversalBrokerIntelInterceptor';

describe('UniversalBrokerIntelInterceptor (Option A Autonomous Routing)', () => {
  it('detects and intercepts shared contacts from an agent and triggers auto-campaign', async () => {
    const mockPrisma = {
      partnerAgent: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'imran_1',
          fullName: 'Agent Imran',
          phoneE164: '+971554206562',
          active: true,
        }),
        upsert: vi.fn().mockResolvedValue({
          id: 'imran_1',
          fullName: 'Agent Imran',
          phoneE164: '+971554206562',
        }),
      },
      lead: {
        create: vi.fn().mockResolvedValue({ id: 'lead_auto_1' }),
      },
      taskNodeRecord: {
        create: vi.fn().mockResolvedValue({ id: 'task_auto_1' }),
      },
    } as any;

    const interceptor = new UniversalBrokerIntelInterceptor(mockPrisma);
    const inboundMsg = 'Arslan bhai, this landlord has 3BR in Pacifica DH2: tariq.owner@gmail.com 0501234567';

    const result = await interceptor.interceptInboundMessage(
      '+971554206562',
      inboundMsg,
      '+971589969886'
    );

    expect(result).not.toBeNull();
    expect(result?.isBrokerIntel).toBe(true);
    expect(result?.partnerAgentName).toBe('Agent Imran');
    expect(result?.extractedContactsCount).toBe(1);
    expect(result?.autoCampaignLaunched).toBe(true);
    expect(result?.responseReply).toContain('Received and verified');
  });

  it('auto-registers unknown agent who shares property owner numbers and responds with 50/50 split acknowledgment', async () => {
    const mockPrisma = {
      partnerAgent: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({
          id: 'new_broker_99',
          fullName: 'Partner Agent (776655)',
          phoneE164: '+971507776655',
        }),
      },
      lead: {
        create: vi.fn().mockResolvedValue({ id: 'lead_auto_2' }),
      },
      taskNodeRecord: {
        create: vi.fn().mockResolvedValue({ id: 'task_auto_2' }),
      },
    } as any;

    const interceptor = new UniversalBrokerIntelInterceptor(mockPrisma);
    const inboundMsg = 'Hello White Caves, I am broker Farhan. Sharing direct seller in Vardon DH2: 0558889900 price 1.7M';

    const result = await interceptor.interceptInboundMessage(
      '+971507776655',
      inboundMsg,
      '+971589969886'
    );

    expect(result).not.toBeNull();
    expect(result?.isBrokerIntel).toBe(true);
    expect(result?.extractedContactsCount).toBe(1);
    expect(result?.autoCampaignLaunched).toBe(true);
  });
});
