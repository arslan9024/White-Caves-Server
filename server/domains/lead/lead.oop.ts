// server/domains/lead/lead.oop.ts (< 350 lines | AEG-042 & AEG-046)
export type LeadTemperature = 'ICE_COLD' | 'COLD' | 'WARM' | 'HOT' | 'CONVERTED' | 'ARCHIVED';
export type LeadRole = 'UNKNOWN' | 'TENANT' | 'LANDLORD' | 'BUYER' | 'SELLER';

export interface LeadSnapshot {
  readonly leadId: string;
  readonly canonicalE164: string | null;
  readonly whatsappJid: string;
  readonly temperature: LeadTemperature;
  readonly role: LeadRole;
  readonly assignedAgent: 'DIANA' | 'LINDA' | 'NINA';
}

export class LeadAggregate {
  private current: LeadSnapshot;

  constructor(initial: LeadSnapshot) {
    this.current = Object.freeze({ ...initial });
  }

  public get snapshot(): Readonly<LeadSnapshot> {
    return this.current;
  }

  /** Resolve @lid, @uid, or @c.us WhatsApp JID to canonical E.164 phone. */
  public static extractDigitsFromJid(jid: string): string | null {
    const match = jid.match(/^(\d{7,15})@(c\.us|s\.whatsapp\.net|lid|uid)$/i);
    return match ? `+${match[1]}` : null;
  }

  public bindResolvedE164(e164: string): Readonly<LeadSnapshot> {
    if (!/^\+[1-9]\d{7,14}$/.test(e164)) {
      throw new Error(`LEAD_JID_ERR:INVALID_E164_${e164}`);
    }
    this.current = Object.freeze({ ...this.current, canonicalE164: e164 });
    return this.current;
  }

  public recordGreetingSent(): Readonly<LeadSnapshot> {
    if (this.current.temperature === 'ICE_COLD') {
      this.current = Object.freeze({ ...this.current, temperature: 'COLD' });
    }
    return this.current;
  }

  public classifyReply(role: Exclude<LeadRole, 'UNKNOWN'>): Readonly<LeadSnapshot> {
    this.current = Object.freeze({
      ...this.current,
      role,
      temperature: 'WARM',
      assignedAgent: 'NINA',
    });
    return this.current;
  }

  public markQualified(): Readonly<LeadSnapshot> {
    this.current = Object.freeze({
      ...this.current,
      temperature: 'HOT',
    });
    return this.current;
  }
}
