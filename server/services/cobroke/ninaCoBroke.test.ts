import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  parseIntentFromMessage,
  NinaCoBrokeIntentClassifier,
} from './NinaCoBrokeIntentClassifier';
import {
  matchCoBrokeToInternalInventory,
  matchCoBrokeToInternalLeads,
  calculateCoBrokeSplit,
  sanitizeListingText,
} from './coBrokeMatching.fp';
import { LindaCoBrokeResponder } from './LindaCoBrokeResponder';

describe('Nina & Linda DAMAC Hills 2 A2A Co-Broking Engine', () => {
  const classifier = new NinaCoBrokeIntentClassifier();

  it('classifies Case 1: LEASING + ASKING + TENANT', () => {
    const msg = 'Hi, do you have 3BR villa in DAMAC Hills 2 for rent? Have a direct tenant budget 95k';
    const intent = classifier.classify(msg);
    expect(intent.dealType).toBe('LEASING');
    expect(intent.direction).toBe('ASKING');
    expect(intent.counterpartyRole).toBe('TENANT');
    expect(intent.caseCode).toBe('CASE_1_LEASING_ASKING_TENANT');
    expect(intent.bedrooms).toBe(3);
    expect(intent.budgetOrPriceAed).toBe(95000);
  });

  it('classifies Case 2: LEASING + PROVIDING + LANDLORD', () => {
    const msg = 'I have direct landlord 3bed in DH2 rental 100k 4 cheques available with me';
    const intent = classifier.classify(msg);
    expect(intent.dealType).toBe('LEASING');
    expect(intent.direction).toBe('PROVIDING');
    expect(intent.counterpartyRole).toBe('LANDLORD');
    expect(intent.caseCode).toBe('CASE_2_LEASING_PROVIDING_LANDLORD');
    expect(intent.chequesCount).toBe(4);
  });

  it('classifies Case 3: LEASING + ASKING + LANDLORD', () => {
    const msg = 'Looking for tenant for our landlord in Damac Hills 2 4 bedroom villa';
    const intent = classifier.classify(msg);
    expect(intent.dealType).toBe('LEASING');
    expect(intent.direction).toBe('ASKING');
    expect(intent.counterpartyRole).toBe('LANDLORD');
    expect(intent.caseCode).toBe('CASE_3_LEASING_ASKING_LANDLORD');
  });

  it('classifies Case 4: LEASING + PROVIDING + TENANT', () => {
    const msg = 'I have tenant ready with me for rent in DH2 3BR 90k';
    const intent = classifier.classify(msg);
    expect(intent.dealType).toBe('LEASING');
    expect(intent.direction).toBe('PROVIDING');
    expect(intent.counterpartyRole).toBe('TENANT');
    expect(intent.caseCode).toBe('CASE_4_LEASING_PROVIDING_TENANT');
  });

  it('classifies Case 5: SALE + ASKING + BUYER', () => {
    const msg = 'Any 3BR for sale in DH2? My buyer looking for budget 1.5M';
    const intent = classifier.classify(msg);
    expect(intent.dealType).toBe('SALE');
    expect(intent.direction).toBe('ASKING');
    expect(intent.counterpartyRole).toBe('BUYER');
    expect(intent.caseCode).toBe('CASE_5_SALE_ASKING_BUYER');
    expect(intent.bedrooms).toBe(3);
  });

  it('classifies Case 6: SALE + PROVIDING + SELLER', () => {
    const msg = 'I have direct seller unit in DH2 4BR price 1.8M keys with me';
    const intent = classifier.classify(msg);
    expect(intent.dealType).toBe('SALE');
    expect(intent.direction).toBe('PROVIDING');
    expect(intent.counterpartyRole).toBe('SELLER');
    expect(intent.caseCode).toBe('CASE_6_SALE_PROVIDING_SELLER');
    expect(intent.bedrooms).toBe(4);
  });

  it('classifies Case 7: SALE + ASKING + SELLER', () => {
    const msg = 'Need buyer for seller in Damac Hills 2 3 bedroom';
    const intent = classifier.classify(msg);
    expect(intent.dealType).toBe('SALE');
    expect(intent.direction).toBe('ASKING');
    expect(intent.counterpartyRole).toBe('SELLER');
    expect(intent.caseCode).toBe('CASE_7_SALE_ASKING_SELLER');
  });

  it('classifies Case 8: SALE + PROVIDING + BUYER', () => {
    const msg = 'I have cash buyer ready for sale in DH2 budget 1.6M';
    const intent = classifier.classify(msg);
    expect(intent.dealType).toBe('SALE');
    expect(intent.direction).toBe('PROVIDING');
    expect(intent.counterpartyRole).toBe('BUYER');
    expect(intent.caseCode).toBe('CASE_8_SALE_PROVIDING_BUYER');
  });

  it('strips sensitive villa and plot numbers from listing text', () => {
    const raw = 'Stunning 3BR Villa #142 in Pacifica DH2, Plot 9982 door 12';
    const sanitized = sanitizeListingText(raw);
    expect(sanitized).not.toContain('142');
    expect(sanitized).not.toContain('9982');
    expect(sanitized).toContain('[REDACTED]');
  });

  it('calculates 50/50 commission split with UAE 5% VAT reserve', () => {
    const split = calculateCoBrokeSplit(10000, 0.5);
    expect(split.totalCommissionAed).toBe(10000);
    expect(split.partnerShareAed).toBe(5000);
    expect(split.internalShareAed).toBe(5000);
    expect(split.statutoryVatAed).toBe(250);
    expect(split.netCompanyAed).toBe(4750);
  });

  it('matches asking intent to internal inventory and generates sanitized reply', async () => {
    const mockPrisma = {
      partnerAgent: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'agent_123',
          fullName: 'Kareem agent D2',
          phoneE164: '+971509988776',
          brokerageName: 'Delta Brokerage',
          active: true,
        }),
      },
      property: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'prop_001',
            referenceNumber: 'WC-1001',
            title: 'Luxury Villa #302 in DH2',
            community: 'DAMAC Hills 2',
            bedrooms: 3,
            bathrooms: 3,
            price: 95000,
            type: 'RENTAL',
            statusCode: 1,
            status: 'AVAILABLE',
          },
        ]),
      },
      coBrokeThread: {
        create: vi.fn().mockResolvedValue({ id: 'thread_abc', status: 'MATCHED' }),
      },
      coBrokeIntentLog: {
        create: vi.fn().mockResolvedValue({ id: 'log_xyz' }),
      },
      taskNodeRecord: {
        create: vi.fn().mockResolvedValue({ id: 'task_form_i_1' }),
      },
    } as any;

    const responder = new LindaCoBrokeResponder(mockPrisma);
    const result = await responder.handleInboundMessage(
      '+971509988776',
      'Hi White Caves, do you have 3BR villa in DAMAC Hills 2 for rent? Have a direct tenant'
    );

    expect(result).not.toBeNull();
    expect(result?.intent.caseCode).toBe('CASE_1_LEASING_ASKING_TENANT');
    expect(result?.replyText).toContain('Form I');
    expect(result?.replyText).not.toContain('302');
    expect(mockPrisma.taskNodeRecord.create).toHaveBeenCalled();
  });
});
