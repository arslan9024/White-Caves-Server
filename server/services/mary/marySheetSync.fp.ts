/**
 * Mary Inventory Manager — Akoya Sheet Sync & Phone Normalization (AEG-042 Pure FP)
 */
export const AKOYA_ARSLAN_SHEET_ID = '1gV4-hSAhDyWsivajBb2E2DSs25CMbqhc-6oufP1ZX04' as const;
export const AKOYA_PMS_SHEET_ID = '1NRqC1GywTZqKGfzeqM3ZrGb2nh9WOyOQr3xHMP4c1-o' as const;

export const KEEP_STATUS_ARSLAN = new Set([
  'available for rent',
  'rented',
  'sale as vot',
  'occupied by owner',
]);

export const KEEP_STATUS_PMS = new Set(['1', '3', '4', '5']);

export function normalizeUaeOrIntlPhone(raw: string): string | null {
  const cleaned = String(raw || '').replace(/[^\d+]/g, '');
  if (!cleaned || cleaned === '0' || cleaned === '971' || cleaned === '9710') return null;
  if (cleaned.startsWith('00')) return `+${cleaned.slice(2)}`;
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.startsWith('05') && cleaned.length === 10) return `+971${cleaned.slice(1)}`;
  if (cleaned.startsWith('971') && cleaned.length >= 11) return `+${cleaned}`;
  return cleaned.length >= 8 ? `+${cleaned}` : null;
}

export function normalizePhoneList(rawList: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of rawList) {
    const norm = normalizeUaeOrIntlPhone(raw);
    if (norm) out.add(norm);
  }
  return [...out];
}
