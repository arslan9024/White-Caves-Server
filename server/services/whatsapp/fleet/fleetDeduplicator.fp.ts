/**
 * fleetDeduplicator.fp.ts — Pure Functional E.164 Deduplication (AEG-042 / AEG-046)
 *
 * Normalizes phone numbers to canonical E.164 (+971...) and deduplicates
 * WhatsApp fleet SIM records by full canonical digits (zero last-4 collisions),
 * preferring READY/CONNECTED entries over stale ones.
 */

export interface DeduplicatableFleetSim {
  phoneDigits?: string;
  maskedPhone?: string;
  phoneE164?: string;
  phoneNumber?: string;
  phone?: string;
  status?: string;
  role?: string;
}

const STATUS_PRIORITY: Record<string, number> = {
  READY: 5,
  CONNECTED: 5,
  AUTHENTICATED: 4,
  PAIRING: 3,
  INITIALIZING: 2,
  NEEDS_PAIRING: 1,
  DISCONNECTED: 0,
};

/**
 * Normalizes a raw UAE/international phone string to canonical E.164 (+digits).
 */
export function normalizePhoneToE164(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return `+${digits.slice(2)}`;
  if (digits.startsWith('05') && digits.length === 10) return `+971${digits.slice(1)}`;
  if (digits.startsWith('5') && digits.length === 9) return `+971${digits}`;
  return `+${digits}`;
}

/**
 * Deduplicates fleet SIM records by canonical E.164 key.
 * When duplicates exist, keeps the record with higher connection status priority.
 */
export function deduplicateFleetSims<T extends DeduplicatableFleetSim>(
  sims: readonly T[],
): T[] {
  const byKey = new Map<string, T>();

  for (const sim of sims) {
    const rawKey = sim.phoneE164 || sim.phoneNumber || sim.phone || sim.phoneDigits || sim.maskedPhone || '';
    const canonical = normalizePhoneToE164(rawKey);
    const digitsOnly = canonical.replace(/\D/g, '');
    const key = digitsOnly || canonical;
    if (!key) continue;

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...sim, phoneE164: canonical || sim.phoneE164 });
      continue;
    }

    const existingScore = STATUS_PRIORITY[String(existing.status ?? '').toUpperCase()] ?? 0;
    const candidateScore = STATUS_PRIORITY[String(sim.status ?? '').toUpperCase()] ?? 0;
    if (candidateScore > existingScore) {
      byKey.set(key, { ...sim, phoneE164: canonical || sim.phoneE164 });
    }
  }

  return Array.from(byKey.values());
}
