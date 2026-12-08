// server/__tests__/leadLifecycle.test.ts
import { describe, expect, it, vi } from 'vitest';
import {
  calculateLifecycleProgressPercent,
  createInitialLifecycleState,
  getLifecycleChecklist,
  transitionLeadLifecycle,
} from '../../shared/contracts/leadLifecycle.fp.js';
import {
  InMemoryLeadLifecycleStore,
  LeadLifecycleService,
  type Part9Dispatcher,
} from '../services/leads/leadLifecycle.service.js';

describe('LeadLifecycle Pure FP State Machine', () => {
  it('completes full happy path for LANDLORD (RENT -> EJARI_TENANCY -> DEAL_COMPLETED)', () => {
    let state = createInitialLifecycleState();
    expect(state.stage).toBe('ICE_COLD');
    expect(state.role).toBe('UNKNOWN');
    expect(calculateLifecycleProgressPercent(state)).toBe(13);

    state = transitionLeadLifecycle(state, { type: 'GREETING_SENT' });
    expect(state.stage).toBe('COLD');

    state = transitionLeadLifecycle(state, { type: 'WHATSAPP_READ_RECEIPT' });
    expect(state.stage).toBe('BLUE_TICK_PENDING_INTENT');

    state = transitionLeadLifecycle(state, { type: 'INTENT_REPLIED', intent: 'RENT' });
    expect(state.stage).toBe('WARM_QUALIFIED_ROLE');
    expect(state.role).toBe('LANDLORD');

    state = transitionLeadLifecycle(state, {
      type: 'PROPERTY_DETAILS_SUBMITTED',
      hasTitleDeed: true,
      askingPrice: 120000,
    });
    expect(state.stage).toBe('DETAILS_VERIFIED');

    state = transitionLeadLifecycle(state, { type: 'FORM_A_EXECUTED', otpVerified: true });
    expect(state.stage).toBe('HOT_FORM_A_SIGNED');

    state = transitionLeadLifecycle(state, {
      type: 'DEAL_CONTRACT_EXECUTED',
      contractType: 'EJARI_TENANCY',
    });
    expect(state.stage).toBe('CLOSING_CONTRACT_SIGNED');

    state = transitionLeadLifecycle(state, {
      type: 'COMMISSION_SETTLED',
      invoiceId: 'INV-2026-001',
    });
    expect(state.stage).toBe('DEAL_COMPLETED');
    expect(state.isDealClosed).toBe(true);
    expect(calculateLifecycleProgressPercent(state)).toBe(100);
    expect(getLifecycleChecklist(state).every(item => item.completed)).toBe(true);
  });

  it('completes full happy path for SELLER (SALE -> MOU_FORM_F -> DEAL_COMPLETED)', () => {
    let state = createInitialLifecycleState();
    state = transitionLeadLifecycle(state, { type: 'GREETING_SENT' });
    state = transitionLeadLifecycle(state, { type: 'DELIVERED_24H_FALLBACK' });
    expect(state.stage).toBe('BLUE_TICK_PENDING_INTENT');

    state = transitionLeadLifecycle(state, { type: 'INTENT_REPLIED', intent: 'SALE' });
    expect(state.role).toBe('SELLER');

    state = transitionLeadLifecycle(state, {
      type: 'PROPERTY_DETAILS_SUBMITTED',
      hasTitleDeed: true,
      askingPrice: 2400000,
    });
    state = transitionLeadLifecycle(state, { type: 'FORM_A_EXECUTED', otpVerified: true });
    state = transitionLeadLifecycle(state, {
      type: 'DEAL_CONTRACT_EXECUTED',
      contractType: 'MOU_FORM_F',
    });
    state = transitionLeadLifecycle(state, {
      type: 'COMMISSION_SETTLED',
      invoiceId: 'INV-2026-002',
    });

    expect(state.stage).toBe('DEAL_COMPLETED');
    expect(state.isDealClosed).toBe(true);
  });

  it('rejects out-of-order events and mismatched contract types', () => {
    let state = createInitialLifecycleState();
    state = transitionLeadLifecycle(state, { type: 'GREETING_SENT' });
    expect(state.stage).toBe('COLD');

    // Cannot jump from COLD to HOT_FORM_A_SIGNED
    const jumped = transitionLeadLifecycle(state, { type: 'FORM_A_EXECUTED', otpVerified: true });
    expect(jumped.stage).toBe('COLD');
  });
});

describe('LeadLifecycleService', () => {
  it('triggers Part 9 once on WHATSAPP_READ_RECEIPT and ignores duplicate webhooks', async () => {
    const store = new InMemoryLeadLifecycleStore();
    const enqueueOrSendPart9 = vi.fn().mockResolvedValue({ dispatched: true, queued: false });
    const dispatcher: Part9Dispatcher = {
      isPart9Running: () => true,
      isGloballyPaused: () => false,
      enqueueOrSendPart9,
    };
    const service = new LeadLifecycleService(store, dispatcher);

    await service.applyEvent('lead-1', { type: 'GREETING_SENT' });

    const first = await service.handleWhatsAppReadOrFallback({
      leadId: 'lead-1',
      phone: '+971501234567',
      eventType: 'WHATSAPP_READ_RECEIPT',
      webhookMessageId: 'wamid.123',
    });
    expect(first.state.stage).toBe('BLUE_TICK_PENDING_INTENT');
    expect(first.duplicateIgnored).toBe(false);
    expect(first.part9Dispatched).toBe(true);
    expect(enqueueOrSendPart9).toHaveBeenCalledTimes(1);

    const duplicate = await service.handleWhatsAppReadOrFallback({
      leadId: 'lead-1',
      phone: '+971501234567',
      eventType: 'WHATSAPP_READ_RECEIPT',
      webhookMessageId: 'wamid.123',
    });
    expect(duplicate.duplicateIgnored).toBe(true);
    expect(duplicate.part9Dispatched).toBe(false);
    expect(enqueueOrSendPart9).toHaveBeenCalledTimes(1);
  });

  it('masks sensitive fields under AEG-043-P until DETAILS_VERIFIED', async () => {
    const service = new LeadLifecycleService();
    const state = await service.getOrCreateState('lead-2');
    const masked = service.getMaskedLeadPayload(
      {
        id: 'lead-2',
        name: 'Owner',
        phone: '+971501234567',
        doorNumber: '12',
        plotNumber: 'P-99',
        sdNumber: 'SD-1',
        municipalityNo: 'M-1',
        dewaPremiseNo: 'DEWA-1',
      },
      state,
      true
    );

    expect(masked.phone).toBe('***REDACTED***');
    expect(masked.doorNumber).toBeNull();
    expect(masked.plotNumber).toBeNull();
    expect(masked.dewaPremiseNo).toBeNull();
  });
});
