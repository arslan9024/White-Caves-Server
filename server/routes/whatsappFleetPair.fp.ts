// whatsappFleetPair.fp.ts — Pure helpers for WhatsApp Fleet pairing route (12-Way AEG-042)
import { normalizePhoneDigits } from '../services/whatsapp/lindaPoolAccountsConfig.js';

export function toE164Digits(val?: string): string | undefined {
  if (!val) return undefined;
  const d = normalizePhoneDigits(val);
  if (d.startsWith('0') && d.length === 10) return `971${d.slice(1)}`;
  return d.length >= 8 ? d : undefined;
}
