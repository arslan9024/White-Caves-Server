import { describe, it, expect, vi } from 'vitest';
import {
  forwardWhatsappRejectionToCallSection,
  recordSecondConsentForCall,
  listOccasionCallQueue,
} from './occasionCallConsentService.js';

describe('occasionCallConsentService — Two-Level Consent (WhatsApp L1 -> Personal Call L2)', () => {
  it('forwards WhatsApp Level-1 rejection (+971557045588) to Occasion Call Queue, CRM Lead & TMS Task', async () => {
    const mockDb = {
      whatsAppConsent: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({
          id: 'c1',
          phone: '971557045588',
          consent: false,
          rejectionLevel: 1,
          callConsent: 'PENDING',
          callQueueStatus: 'QUEUED_OCCASION_CALL',
          nextOccasionTarget: 'Eid / UAE National Day / New Year Personal MD Greeting',
        }),
      },
      followUpQueue: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      lead: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'lead-call-1' }),
      },
      taskNodeRecord: {
        create: vi.fn().mockResolvedValue({ id: 'tms-call-1' }),
      },
    };

    const res = await forwardWhatsappRejectionToCallSection({
      phone: '+971557045588',
      ownerName: 'TANYA CARL HARRINGTON',
      cluster: 'Vardon',
      reason: 'Owner stopped WhatsApp outreach previously',
      dbOverride: mockDb,
    });

    expect(res.forwarded).toBe(true);
    expect(res.rejectionLevel).toBe(1);
    expect(res.callConsent).toBe('PENDING');
    expect(res.callQueueStatus).toBe('QUEUED_OCCASION_CALL');
    expect(mockDb.lead.create).toHaveBeenCalledTimes(1);
    expect(mockDb.taskNodeRecord.create).toHaveBeenCalledTimes(1);
  });

  it('never re-queues an owner who already declined on Phone Call (Level 2 Permanent DNC)', async () => {
    const mockDb = {
      whatsAppConsent: {
        findUnique: vi.fn().mockResolvedValue({
          phone: '971557045588',
          consent: false,
          rejectionLevel: 2,
          callConsent: 'REJECTED',
          callQueueStatus: 'PERMANENT_DNC_LEVEL_2',
        }),
        upsert: vi.fn().mockResolvedValue({}),
      },
      followUpQueue: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    };

    const res = await forwardWhatsappRejectionToCallSection({
      phone: '+971557045588',
      dbOverride: mockDb,
    });

    expect(res.forwarded).toBe(false);
    expect(res.rejectionLevel).toBe(2);
    expect(res.callQueueStatus).toBe('PERMANENT_DNC_LEVEL_2');
  });

  it('records Second Consent (Phone Call) as REJECTED -> Level 2 Permanent DNC or GRANTED -> Converted', async () => {
    const upsertSpy = vi.fn().mockImplementation(async ({ update }) => ({ phone: '971557045588', ...update }));
    const mockDb = { whatsAppConsent: { upsert: upsertSpy } };

    const rejected = await recordSecondConsentForCall({
      phone: '+971557045588',
      callConsent: 'REJECTED',
      notes: 'Declined politely on Eid greeting call',
      dbOverride: mockDb,
    });
    expect(rejected.rejectionLevel).toBe(2);
    expect(rejected.callQueueStatus).toBe('PERMANENT_DNC_LEVEL_2');
    expect(rejected.consent).toBe(false);

    const warmedUp = await recordSecondConsentForCall({
      phone: '+971557045588',
      callConsent: 'GRANTED',
      notes: 'Happy with Eid call, open to leasing discussion & WhatsApp updates',
      reEnableWhatsapp: true,
      dbOverride: mockDb,
    });
    expect(warmedUp.rejectionLevel).toBe(0);
    expect(warmedUp.callQueueStatus).toBe('CALLED_CONVERTED');
    expect(warmedUp.consent).toBe(true);
  });

  it('lists queued Level-1 leads with KPI summary counts', async () => {
    const mockDb = {
      whatsAppConsent: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: '1',
            phone: '971557045588',
            consent: false,
            ownerName: 'TANYA CARL HARRINGTON',
            cluster: 'Vardon',
            rejectionLevel: 1,
            callConsent: 'PENDING',
            callQueueStatus: 'QUEUED_OCCASION_CALL',
            createdAt: new Date(),
          },
          {
            id: '2',
            phone: '971509998877',
            consent: false,
            ownerName: 'Second Owner',
            cluster: 'Camelia',
            rejectionLevel: 2,
            callConsent: 'REJECTED',
            callQueueStatus: 'PERMANENT_DNC_LEVEL_2',
            createdAt: new Date(),
          },
        ]),
      },
    };

    const queue = await listOccasionCallQueue(mockDb);
    expect(queue.total).toBe(2);
    expect(queue.summary.level1QueuedForCall).toBe(1);
    expect(queue.summary.level2PermanentDnc).toBe(1);
    expect(queue.items[0].phone).toBe('+971557045588');
  });
});
