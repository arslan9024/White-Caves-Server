/**
 * lindaPoolAccountsConfig.fp.ts — Pure deduplication and normalization for
 * WhatsApp pool account configurations.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts)
 */

export interface DeduplicatablePoolAccount {
  phoneNumber: string;
  role?: string;
}

export function normalizeDigitsOnly(phone: string): string {
  return phone.replace(/\D/g, '');
}

/**
 * Deduplicates pool accounts by normalized phone digits.
 * If duplicate phone numbers exist, prefers the `master` role entry,
 * otherwise keeps the first occurrence.
 */
export function deduplicatePoolAccountsByPhone<T extends DeduplicatablePoolAccount>(
  accounts: readonly T[],
): T[] {
  const byDigits = new Map<string, T>();
  for (const acc of accounts) {
    const digits = normalizeDigitsOnly(acc.phoneNumber);
    if (!digits) continue;
    const existing = byDigits.get(digits);
    if (!existing) {
      byDigits.set(digits, acc);
    } else if (acc.role === 'master' && existing.role !== 'master') {
      byDigits.set(digits, acc);
    }
  }
  return Array.from(byDigits.values());
}
