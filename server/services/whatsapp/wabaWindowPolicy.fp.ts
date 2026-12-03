/**
 * Channel-Isolated WhatsApp Policy (AEG-046)
 * Linda (whatsapp-web.js) NEVER uses Meta 24h template locks.
 * Zoe WABA (+971 50 511 0636 Official Cloud API) enforces Meta 24h window + template fallback.
 */

export type WhatsAppChannel = 'LINDA_WEB' | 'ZOE_WABA';

export type WabaTemplateName = 'viewing_reminder' | 'rera_renewal_alert' | 'unit_match_update';

export const ZOE_WABA_NUMBER = '+971 50 511 0636' as const;
export const META_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface ChannelDispatchDecision {
  readonly channel: WhatsAppChannel;
  readonly mode: 'FREEFORM' | 'TEMPLATE_FALLBACK';
  readonly templateName: WabaTemplateName | null;
  readonly windowExpired: boolean;
}

export function evaluateWhatsAppDispatchPolicy(input: {
  readonly channel: WhatsAppChannel;
  readonly lastInboundAtMs: number | null;
  readonly nowMs: number;
  readonly fallbackTemplate?: WabaTemplateName;
}): ChannelDispatchDecision {
  if (input.channel === 'LINDA_WEB') {
    return {
      channel: 'LINDA_WEB',
      mode: 'FREEFORM',
      templateName: null,
      windowExpired: false,
    };
  }

  const elapsed = input.lastInboundAtMs === null ? META_WINDOW_MS + 1 : input.nowMs - input.lastInboundAtMs;
  const windowExpired = elapsed >= META_WINDOW_MS;

  if (windowExpired) {
    return {
      channel: 'ZOE_WABA',
      mode: 'TEMPLATE_FALLBACK',
      templateName: input.fallbackTemplate ?? 'unit_match_update',
      windowExpired: true,
    };
  }

  return {
    channel: 'ZOE_WABA',
    mode: 'FREEFORM',
    templateName: null,
    windowExpired: false,
  };
}
