/**
 * WhatsAppSafeGateway.ts — OOP Safe Wrapper over whatsapp-web.js (AEG-042 / AEG-046)
 * Enforces capabilityPolicy.fp.ts, destroy()-only shutdown, 24h number validation cache,
 * duty-hours presence, and structured telemetry.
 */
import {
  assertCapabilityAllowed,
  isDutyHoursGst,
  maskPhoneAeg043p,
} from './capabilityPolicy.fp.js';

export interface SafeWhatsAppClient {
  getState?: () => Promise<string | null>;
  getWWebVersion?: () => Promise<string>;
  destroy?: () => Promise<void>;
  sendPresenceAvailable?: () => Promise<void>;
  sendPresenceUnavailable?: () => Promise<void>;
  isRegisteredUser?: (jid: string) => Promise<boolean>;
  getNumberId?: (phone: string) => Promise<{ _serialized: string } | null>;
  syncHistory?: (chatId: string) => Promise<boolean>;
  sendMessage?: (chatId: string, content: unknown, options?: unknown) => Promise<unknown>;
}

const NUMBER_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export class WhatsAppSafeGateway {
  private readonly registeredCache = new Map<string, { valid: boolean; expiresAt: number }>();

  public async getHealthTelemetry(client: SafeWhatsAppClient | null): Promise<{
    state: string | null;
    wwebVersion: string | null;
  }> {
    assertCapabilityAllowed('getState');
    assertCapabilityAllowed('getWWebVersion');
    if (!client) return { state: null, wwebVersion: null };
    const [state, wwebVersion] = await Promise.all([
      client.getState ? client.getState().catch(() => null) : Promise.resolve(null),
      client.getWWebVersion ? client.getWWebVersion().catch(() => null) : Promise.resolve(null),
    ]);
    return { state, wwebVersion };
  }

  public async safeDestroy(client: SafeWhatsAppClient | null): Promise<void> {
    assertCapabilityAllowed('destroy');
    if (client?.destroy) {
      await client.destroy();
    }
  }

  public async syncDutyPresence(client: SafeWhatsAppClient | null, hourGst: number): Promise<void> {
    if (!client) return;
    if (isDutyHoursGst(hourGst)) {
      assertCapabilityAllowed('sendPresenceAvailable');
      await client.sendPresenceAvailable?.();
    } else {
      assertCapabilityAllowed('sendPresenceUnavailable');
      await client.sendPresenceUnavailable?.();
    }
  }

  public async validateRecipient(
    client: SafeWhatsAppClient | null,
    rawPhone: string,
    nowMs = Date.now(),
  ): Promise<{ valid: boolean; maskedPhone: string; cached: boolean }> {
    assertCapabilityAllowed('isRegisteredUser');
    assertCapabilityAllowed('getNumberId');
    const maskedPhone = maskPhoneAeg043p(rawPhone);
    const cached = this.registeredCache.get(maskedPhone);
    if (cached && cached.expiresAt > nowMs) {
      return { valid: cached.valid, maskedPhone, cached: true };
    }
    if (!client?.isRegisteredUser) {
      return { valid: false, maskedPhone, cached: false };
    }
    const digits = rawPhone.replace(/\D/g, '');
    const valid = await client.isRegisteredUser(`${digits}@c.us`).catch(() => false);
    this.registeredCache.set(maskedPhone, { valid, expiresAt: nowMs + NUMBER_CACHE_TTL_MS });
    return { valid, maskedPhone, cached: false };
  }

  public async executeClientAction<T>(
    capability: string,
    action: () => Promise<T>,
  ): Promise<T> {
    assertCapabilityAllowed(capability);
    return action();
  }

  public async sendGuardedPayload(
    client: SafeWhatsAppClient | null,
    capability: 'sendMessage' | 'Poll' | 'Location' | 'MessageMedia',
    chatId: string,
    payload: unknown,
    options?: unknown,
  ): Promise<{ ok: boolean; capability: string; result?: unknown; error?: string }> {
    assertCapabilityAllowed(capability);
    assertCapabilityAllowed('sendMessage');
    if (!client?.sendMessage) {
      return { ok: false, capability, error: 'WhatsApp client not connected' };
    }
    const result = await client.sendMessage(chatId, payload, options);
    return { ok: true, capability, result };
  }
}

export const whatsAppSafeGateway = new WhatsAppSafeGateway();
