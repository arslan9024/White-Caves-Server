/**
 * lindaLeadWorkflow.service.ts — OOP Workflow Orchestrator for Linda (AEG-042 / AEG-043-P / AEG-046)
 * Dispatches Poll, Location, and MessageMedia exclusively through WhatsAppSafeGateway.
 */
import { logger } from '../../../utils/logger.js';
import { maskPhoneAeg043p } from '../gateway/capabilityPolicy.fp.js';
import {
  SafeWhatsAppClient,
  WhatsAppSafeGateway,
  whatsAppSafeGateway,
} from '../gateway/WhatsAppSafeGateway.js';
import {
  buildLindaBrochureMedia,
  buildLindaQualificationPoll,
  buildLindaViewingPin,
  LindaBrochureMediaInput,
  LindaQualificationPollInput,
  LindaViewingPinInput,
} from './lindaInteractivePayloads.fp.js';

export interface LindaWorkflowDispatchResult {
  readonly ok: boolean;
  readonly workflow: 'sendPoll' | 'sendLocation' | 'sendMedia';
  readonly maskedPhone: string;
  readonly error?: string;
}

function toWhatsAppChatId(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) {
    throw new Error('Recipient phone number is required.');
  }
  return `${digits}@c.us`;
}

export class LindaLeadWorkflowService {
  constructor(private readonly gateway: WhatsAppSafeGateway = whatsAppSafeGateway) {}

  public async sendPoll(
    client: SafeWhatsAppClient | null,
    rawPhone: string,
    input: LindaQualificationPollInput,
  ): Promise<LindaWorkflowDispatchResult> {
    const maskedPhone = maskPhoneAeg043p(rawPhone);
    const chatId = toWhatsAppChatId(rawPhone);
    const payload = buildLindaQualificationPoll(input);

    const res = await this.gateway.sendGuardedPayload(client, 'Poll', chatId, payload);
    logger.info('[LindaLeadWorkflow] Dispatched qualification poll', {
      workflow: 'sendPoll',
      maskedPhone,
      ok: res.ok,
      optionCount: payload.pollOptions.length,
    });

    return { ok: res.ok, workflow: 'sendPoll', maskedPhone, error: res.error };
  }

  public async sendLocation(
    client: SafeWhatsAppClient | null,
    rawPhone: string,
    input: LindaViewingPinInput,
  ): Promise<LindaWorkflowDispatchResult> {
    const maskedPhone = maskPhoneAeg043p(rawPhone);
    const chatId = toWhatsAppChatId(rawPhone);
    const payload = buildLindaViewingPin(input);

    const res = await this.gateway.sendGuardedPayload(client, 'Location', chatId, payload);
    logger.info('[LindaLeadWorkflow] Dispatched viewing pin', {
      workflow: 'sendLocation',
      maskedPhone,
      ok: res.ok,
    });

    return { ok: res.ok, workflow: 'sendLocation', maskedPhone, error: res.error };
  }

  public async sendMedia(
    client: SafeWhatsAppClient | null,
    rawPhone: string,
    input: LindaBrochureMediaInput,
  ): Promise<LindaWorkflowDispatchResult> {
    const maskedPhone = maskPhoneAeg043p(rawPhone);
    const chatId = toWhatsAppChatId(rawPhone);
    const payload = buildLindaBrochureMedia(input);

    const res = await this.gateway.sendGuardedPayload(
      client,
      'MessageMedia',
      chatId,
      payload,
      payload.caption ? { caption: payload.caption } : undefined,
    );
    logger.info('[LindaLeadWorkflow] Dispatched property media', {
      workflow: 'sendMedia',
      maskedPhone,
      ok: res.ok,
      mimetype: payload.mimetype,
    });

    return { ok: res.ok, workflow: 'sendMedia', maskedPhone, error: res.error };
  }
}

export const lindaLeadWorkflowService = new LindaLeadWorkflowService();
