/**
 * ninaHunterFleetConfig.ts
 * White Caves Real Estate LLC — AI Nina Full Fleet Hunter Account Registry
 *
 * Core Doctrine:
 * 1. ALL 7 active WhatsApp accounts act as HUNTERS in campaign outreach.
 *    No account is excluded from sending initial landlord discovery messages.
 * 2. The PRIMARY MASTER (+971505760056) is ALSO a hunter but doubles as the
 *    exclusive Stage-2+ handoff receiver (once owner shares docs/confirms availability).
 * 3. Each hunter rotates targets from a deduplicated global owner pool, respecting:
 *    - Existing conversation affinity (same account that started the chat continues it)
 *    - Anti-ban warmup caps per account age
 *    - Dubai business hours only (Sun–Thu 09:00–19:30 GST)
 *    - 35–65 second Gaussian delay between sends
 *    - 12 new conversations/day/account; 300/month/account
 * 4. Stage 2 Handoff: Whenever a landlord confirms availability or shares docs,
 *    all further conversation is handed exclusively to Primary Master +971505760056.
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import { isReservedUnderReviewDigits, normalizeMsisdnDigits } from '../whatsapp/fleet/fleetCanonicalIndex.fp.js';
import {
  DUPLICATE_SIM03_REPLACEMENT_PHONE,
  DUPLICATE_SIM03_REPLACEMENT_SESSION,
} from '../whatsapp/fleet/fleetRoles.constants.js';

export interface HunterAccount {
  id: string;
  phoneNumber: string;
  digits: string;
  displayName: string;
  sessionName: string;
  isPrimaryMaster: boolean;
  underReview?: boolean;
  /** Estimated LevelDB session size (KB) — proxy for history richness */
  sessionSizeKB: number;
  /** Anti-ban hourly cap (from 7-day SIM warmup policy) */
  hourlyCap: number;
  /** New-conversation daily limit (from anti-ban config) */
  dailyNewConvLimit: number;
}

/** All 7 legacy/live WhatsApp accounts (length preserved for scheduler tests) */
export const NINA_HUNTER_FLEET: HunterAccount[] = [
  {
    id: '971505760056',
    phoneNumber: '+971505760056',
    digits: '971505760056',
    displayName: 'Primary Master Closer — Arslan Malik (MD)',
    sessionName: 'session-971505760056',
    isPrimaryMaster: true,
    sessionSizeKB: 80806,
    hourlyCap: 25,
    dailyNewConvLimit: 12,
  },
  {
    id: normalizeMsisdnDigits(DUPLICATE_SIM03_REPLACEMENT_PHONE),
    phoneNumber: DUPLICATE_SIM03_REPLACEMENT_PHONE,
    digits: normalizeMsisdnDigits(DUPLICATE_SIM03_REPLACEMENT_PHONE),
    displayName: 'Hunter SIM 03 — DH2 Discovery',
    sessionName: DUPLICATE_SIM03_REPLACEMENT_SESSION,
    isPrimaryMaster: false,
    sessionSizeKB: 101338,
    hourlyCap: 18,
    dailyNewConvLimit: 12,
  },
  {
    id: '971563616136',
    phoneNumber: '+971563616136',
    digits: '971563616136',
    displayName: 'Master Closer SIM 11 — DH2 Closer',
    sessionName: 'session-971563616136',
    isPrimaryMaster: false,
    underReview: true,
    sessionSizeKB: 69719,
    hourlyCap: 18,
    dailyNewConvLimit: 12,
  },
  {
    id: '971589969886',
    phoneNumber: '+971589969886',
    digits: '971589969886',
    displayName: 'Hunter SIM 04 — DH2 Discovery',
    sessionName: 'session-971589969886',
    isPrimaryMaster: false,
    sessionSizeKB: 70237,
    hourlyCap: 18,
    dailyNewConvLimit: 12,
  },
  {
    id: '971559156636',
    phoneNumber: '+971559156636',
    digits: '971559156636',
    displayName: 'Hunter SIM 06 — DH2 Discovery',
    sessionName: 'session-971559156636',
    isPrimaryMaster: false,
    sessionSizeKB: 32023,
    hourlyCap: 18,
    dailyNewConvLimit: 12,
  },
  {
    id: '971553633595',
    phoneNumber: '+971553633595',
    digits: '971553633595',
    displayName: 'Hunter SIM 05 — DH2 Discovery (Warming Up)',
    sessionName: 'session-971553633595',
    isPrimaryMaster: false,
    sessionSizeKB: 1156,
    hourlyCap: 5, // Day 1-2 warmup cap
    dailyNewConvLimit: 5,
  },
  {
    id: '971503869886',
    phoneNumber: '+971503869886',
    digits: '971503869886',
    displayName: 'Hunter SIM 02 — DH2 Discovery (Warming Up)',
    sessionName: 'session-971503869886',
    isPrimaryMaster: false,
    sessionSizeKB: 5229,
    hourlyCap: 10, // Day 3-4 warmup cap
    dailyNewConvLimit: 10,
  },
];

export const PRIMARY_MASTER_ACCOUNT = NINA_HUNTER_FLEET.find((a) => a.isPrimaryMaster)!;

/**
 * Returns active, deduplicated hunter accounts:
 * - Excludes any account marked `underReview: true` or matching reserved `UNDER_REVIEW` digits (`***6136`)
 * - Deduplicates by normalized digits, preferring `isPrimaryMaster` when duplicates occur.
 */
export function getActiveDeduplicatedHunterAccounts(): HunterAccount[] {
  const byDigits = new Map<string, HunterAccount>();
  for (const account of NINA_HUNTER_FLEET) {
    const cleanDigits = account.digits.replace(/\D/g, '');
    if (!cleanDigits) continue;
    if (account.underReview || isReservedUnderReviewDigits(cleanDigits)) {
      continue;
    }
    const existing = byDigits.get(cleanDigits);
    if (!existing) {
      byDigits.set(cleanDigits, account);
    } else if (account.isPrimaryMaster && !existing.isPrimaryMaster) {
      byDigits.set(cleanDigits, account);
    }
  }
  return Array.from(byDigits.values());
}

/** Total fleet daily new-conversation capacity */
export function fleetDailyCapacity(): number {
  return NINA_HUNTER_FLEET.reduce((sum, a) => sum + a.dailyNewConvLimit, 0);
}

/** Estimated days to cover all owner targets at current fleet capacity */
export function estimatedDaysToComplete(totalTargets: number): number {
  const daily = fleetDailyCapacity();
  return Math.ceil(totalTargets / daily);
}

/**
 * Distributes owner targets across the full hunter fleet.
 * Returns a slot-assignment map: accountId → array of owner indices.
 */
export function distributeTargetsAcrossFleet(
  totalOwners: number,
): Map<string, number[]> {
  const distribution = new Map<string, number[]>(
    NINA_HUNTER_FLEET.map((a) => [a.id, []]),
  );

  let ownerIdx = 0;
  while (ownerIdx < totalOwners) {
    for (const account of NINA_HUNTER_FLEET) {
      if (ownerIdx >= totalOwners) break;
      const slot = distribution.get(account.id)!;
      if (slot.length < account.dailyNewConvLimit) {
        slot.push(ownerIdx++);
      }
    }
  }
  return distribution;
}
