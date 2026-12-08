// server/services/leads/leadLifecycle.service.ts (OOP Service - AEG-046)
import {
  createInitialLifecycleState,
  transitionLeadLifecycle,
  type LeadLifecycleState,
  type LifecycleEvent,
} from '../../../shared/contracts/leadLifecycle.fp.js';

export interface LeadLifecycleStore {
  getState(leadId: string): Promise<LeadLifecycleState | null>;
  saveState(leadId: string, state: LeadLifecycleState): Promise<void>;
  hasProcessedWebhook(dedupKey: string): Promise<boolean>;
  markWebhookProcessed(dedupKey: string): Promise<void>;
}

export interface Part9Dispatcher {
  isPart9Running(): boolean;
  isGloballyPaused(): boolean;
  enqueueOrSendPart9(leadId: string, phone: string): Promise<{ dispatched: boolean; queued: boolean }>;
}

export interface SensitiveLeadFields {
  id: string;
  name?: string | null;
  phone?: string | null;
  doorNumber?: string | null;
  plotNumber?: string | null;
  sdNumber?: string | null;
  municipalityNo?: string | null;
  dewaPremiseNo?: string | null;
}

export class InMemoryLeadLifecycleStore implements LeadLifecycleStore {
  private readonly states = new Map<string, LeadLifecycleState>();
  private readonly processedWebhooks = new Set<string>();

  async getState(leadId: string): Promise<LeadLifecycleState | null> {
    return this.states.get(leadId) ?? null;
  }

  async saveState(leadId: string, state: LeadLifecycleState): Promise<void> {
    this.states.set(leadId, state);
  }

  async hasProcessedWebhook(dedupKey: string): Promise<boolean> {
    return this.processedWebhooks.has(dedupKey);
  }

  async markWebhookProcessed(dedupKey: string): Promise<void> {
    this.processedWebhooks.add(dedupKey);
  }
}

export class LeadLifecycleService {
  constructor(
    private readonly store: LeadLifecycleStore = new InMemoryLeadLifecycleStore(),
    private readonly part9Dispatcher?: Part9Dispatcher
  ) {}

  async getOrCreateState(leadId: string): Promise<LeadLifecycleState> {
    const existing = await this.store.getState(leadId);
    if (existing) return existing;
    const initial = createInitialLifecycleState();
    await this.store.saveState(leadId, initial);
    return initial;
  }

  async applyEvent(leadId: string, event: LifecycleEvent): Promise<LeadLifecycleState> {
    const current = await this.getOrCreateState(leadId);
    const next = transitionLeadLifecycle(current, event);
    if (next !== current) {
      await this.store.saveState(leadId, next);
    }
    return next;
  }

  async handleWhatsAppReadOrFallback(params: {
    leadId: string;
    phone: string;
    eventType: 'WHATSAPP_READ_RECEIPT' | 'DELIVERED_24H_FALLBACK';
    webhookMessageId?: string;
  }): Promise<{
    state: LeadLifecycleState;
    duplicateIgnored: boolean;
    part9Dispatched: boolean;
    part9Queued: boolean;
  }> {
    const dedupKey = `${params.leadId}:${params.eventType}:${params.webhookMessageId ?? 'default'}`;
    if (await this.store.hasProcessedWebhook(dedupKey)) {
      const state = await this.getOrCreateState(params.leadId);
      return { state, duplicateIgnored: true, part9Dispatched: false, part9Queued: false };
    }

    const before = await this.getOrCreateState(params.leadId);
    const after = await this.applyEvent(params.leadId, { type: params.eventType });
    await this.store.markWebhookProcessed(dedupKey);

    let part9Dispatched = false;
    let part9Queued = false;

    if (
      before.stage === 'COLD' &&
      after.stage === 'BLUE_TICK_PENDING_INTENT' &&
      this.part9Dispatcher &&
      this.part9Dispatcher.isPart9Running() &&
      !this.part9Dispatcher.isGloballyPaused()
    ) {
      const res = await this.part9Dispatcher.enqueueOrSendPart9(params.leadId, params.phone);
      part9Dispatched = res.dispatched;
      part9Queued = res.queued;
    }

    return { state: after, duplicateIgnored: false, part9Dispatched, part9Queued };
  }

  getMaskedLeadPayload(
    lead: SensitiveLeadFields,
    state: LeadLifecycleState,
    hasInternalPermission: boolean
  ): SensitiveLeadFields {
    const isVerified =
      hasInternalPermission &&
      (state.stage === 'DETAILS_VERIFIED' ||
        state.stage === 'HOT_FORM_A_SIGNED' ||
        state.stage === 'CLOSING_CONTRACT_SIGNED' ||
        state.stage === 'DEAL_COMPLETED');

    if (isVerified) return lead;

    return {
      id: lead.id,
      name: lead.name ?? null,
      phone: lead.phone ? '***REDACTED***' : null,
      doorNumber: null,
      plotNumber: null,
      sdNumber: null,
      municipalityNo: null,
      dewaPremiseNo: null,
    };
  }
}
