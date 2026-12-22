export class WhatsAppCapabilityPolicyError extends Error {
  public readonly code = 'ERR_WHATSAPP_CAPABILITY_BLOCKED';
  public readonly capability: string;

  constructor(capability: string, reason: string) {
    super(`[WhatsAppSafeGateway] Blocked capability "${capability}": ${reason}`);
    this.name = 'WhatsAppCapabilityPolicyError';
    this.capability = capability;
  }
}
