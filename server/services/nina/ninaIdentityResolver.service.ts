/**
 * ninaIdentityResolver.service.ts
 * Stateful OOP service & LRU cache linking phoneE164 <-> cUsJid <-> lidJid.
 * AEGIS V6.0: AEG-042 (<350 lines), AEG-043-P (log masking), AEG-046 (Stateful OOP).
 */

import {
  maskJidForLog,
  parseNinaTarget,
  toCUsJid,
  type ParsedNinaTarget,
} from './ninaJidCodec.fp.js';

export interface WhatsAppClientLike {
  getContactById?: (id: string) => Promise<{
    number?: string;
    id?: { _serialized?: string; user?: string };
  } | null>;
  getNumberId?: (number: string) => Promise<{
    _serialized?: string;
    user?: string;
  } | null>;
}

export interface WhatsAppMessageLike {
  from?: string;
  author?: string;
  senderPn?: string;
}

export interface IdentityRecord {
  phoneE164?: string;
  cUsJid?: string;
  lidJid?: string;
  updatedAt: number;
}

export interface ResolvedOutboundTarget {
  jid: string;
  phoneE164?: string;
  lidJid?: string;
  parsed: ParsedNinaTarget;
}

const MAX_CACHE_ENTRIES = 5_000;

export class NinaIdentityResolverService {
  private readonly lidToRecord = new Map<string, IdentityRecord>();
  private readonly phoneToRecord = new Map<string, IdentityRecord>();

  private setMapping(phoneE164?: string, lidJid?: string): void {
    const now = Date.now();
    const cUsJid = phoneE164 ? toCUsJid(phoneE164) : undefined;
    const record: IdentityRecord = { phoneE164, cUsJid, lidJid, updatedAt: now };

    if (lidJid) {
      if (this.lidToRecord.size >= MAX_CACHE_ENTRIES) {
        const firstKey = this.lidToRecord.keys().next().value;
        if (firstKey) this.lidToRecord.delete(firstKey);
      }
      this.lidToRecord.set(lidJid, record);
    }

    if (phoneE164) {
      if (this.phoneToRecord.size >= MAX_CACHE_ENTRIES) {
        const firstKey = this.phoneToRecord.keys().next().value;
        if (firstKey) this.phoneToRecord.delete(firstKey);
      }
      this.phoneToRecord.set(phoneE164, record);
    }
  }

  /**
   * Records inbound WhatsApp identity, resolving @lid -> phoneE164 when possible.
   */
  async recordInboundIdentity(
    msg: WhatsAppMessageLike,
    client?: WhatsAppClientLike
  ): Promise<IdentityRecord | null> {
    const rawSender = msg.author || msg.from || '';
    const parsed = parseNinaTarget(rawSender);

    if (parsed.kind === 'LID_JID' && parsed.lidJid) {
      let phoneE164: string | undefined;
      if (msg.senderPn) {
        const pnParsed = parseNinaTarget(msg.senderPn);
        phoneE164 = pnParsed.e164;
      }
      if (!phoneE164 && client?.getContactById) {
        const contact = await client.getContactById(parsed.lidJid).catch(() => null);
        const candidate = contact?.number || contact?.id?.user;
        if (candidate) {
          const contactParsed = parseNinaTarget(candidate);
          phoneE164 = contactParsed.e164;
        }
      }
      if (phoneE164) {
        this.setMapping(phoneE164, parsed.lidJid);
        return { phoneE164, cUsJid: toCUsJid(phoneE164), lidJid: parsed.lidJid, updatedAt: Date.now() };
      }
      this.setMapping(undefined, parsed.lidJid);
      return { lidJid: parsed.lidJid, updatedAt: Date.now() };
    }

    if (parsed.e164) {
      this.setMapping(parsed.e164, undefined);
      return { phoneE164: parsed.e164, cUsJid: parsed.cUsJid, updatedAt: Date.now() };
    }

    return null;
  }

  /**
   * Resolves any raw target (phone, E.164, @c.us, @lid) to a canonical sendable JID.
   */
  async resolveOutboundTarget(
    rawTarget: string,
    client?: WhatsAppClientLike
  ): Promise<ResolvedOutboundTarget | null> {
    const parsed = parseNinaTarget(rawTarget);
    if (parsed.kind === 'INVALID' || parsed.kind === 'GROUP_JID') {
      return null;
    }

    if (parsed.kind === 'LID_JID' && parsed.lidJid) {
      const cached = this.lidToRecord.get(parsed.lidJid);
      return {
        jid: parsed.lidJid,
        phoneE164: cached?.phoneE164,
        lidJid: parsed.lidJid,
        parsed,
      };
    }

    if (parsed.e164) {
      const cached = this.phoneToRecord.get(parsed.e164);
      if (cached?.lidJid) {
        return {
          jid: cached.lidJid,
          phoneE164: parsed.e164,
          lidJid: cached.lidJid,
          parsed,
        };
      }

      if (client?.getNumberId) {
        const digits = parsed.e164.slice(1);
        const numberId = await client.getNumberId(digits).catch(() => null);
        const serialized = numberId?._serialized;
        if (serialized) {
          if (serialized.endsWith('@lid')) {
            this.setMapping(parsed.e164, serialized);
          }
          return {
            jid: serialized,
            phoneE164: parsed.e164,
            lidJid: serialized.endsWith('@lid') ? serialized : undefined,
            parsed,
          };
        }
      }

      return {
        jid: parsed.cUsJid || toCUsJid(parsed.e164),
        phoneE164: parsed.e164,
        parsed,
      };
    }

    return null;
  }

  /**
   * Resolves any @lid, @c.us, or raw phone to a displayable E.164 phone if known.
   */
  resolveDisplayPhone(jidOrPhone: string): string {
    const parsed = parseNinaTarget(jidOrPhone);
    if (parsed.e164) return parsed.e164;
    if (parsed.kind === 'LID_JID' && parsed.lidJid) {
      const cached = this.lidToRecord.get(parsed.lidJid);
      if (cached?.phoneE164) return cached.phoneE164;
    }
    return maskJidForLog(jidOrPhone);
  }

  /**
   * Explicitly seeds a bidirectional mapping (useful for tests and hydration).
   */
  seedMapping(phoneE164: string, lidJid: string): void {
    const parsedPhone = parseNinaTarget(phoneE164);
    const parsedLid = parseNinaTarget(lidJid);
    if (parsedPhone.e164 && parsedLid.lidJid) {
      this.setMapping(parsedPhone.e164, parsedLid.lidJid);
    }
  }
}

export const ninaIdentityResolver = new NinaIdentityResolverService();
