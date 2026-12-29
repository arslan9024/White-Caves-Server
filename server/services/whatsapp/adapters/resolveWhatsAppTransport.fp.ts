/**
 * @file server/services/whatsapp/adapters/resolveWhatsAppTransport.fp.ts
 * @description Pure FP selector resolving the active WhatsApp transport from env config.
 * Defaults safely to WWEBJS so production behavior stays unchanged until flipped.
 * @governance AEG-042 (< 350 lines), AEG-046 (Pure FP), TURING-RETURN-STATUS-022
 */

import type { WhatsAppTransportType } from './IWhatsAppTransportAdapter.js';

export const DEFAULT_WHATSAPP_TRANSPORT: WhatsAppTransportType = 'WWEBJS';

export interface TransportResolutionResult {
  readonly ok: boolean;
  readonly transport: WhatsAppTransportType;
  readonly source: 'env' | 'default';
  readonly rawValue?: string;
}

const VALID_TRANSPORTS: ReadonlySet<WhatsAppTransportType> = new Set<WhatsAppTransportType>([
  'WWEBJS',
  'BAILEYS',
  'META_CLOUD',
]);

/**
 * 1. Resolves the WhatsApp transport type from a raw env value (e.g. process.env.WA_TRANSPORT).
 * 2. Unknown or empty values fail safe back to WWEBJS.
 */
export function resolveWhatsAppTransport(rawValue?: string | null): TransportResolutionResult {
  const normalized = (rawValue ?? '').trim().toUpperCase() as WhatsAppTransportType;
  if (normalized && VALID_TRANSPORTS.has(normalized)) {
    return {
      ok: true,
      transport: normalized,
      source: 'env',
      rawValue: normalized,
    };
  }
  return {
    ok: normalized.length === 0,
    transport: DEFAULT_WHATSAPP_TRANSPORT,
    source: 'default',
    ...(rawValue ? { rawValue } : {}),
  };
}
