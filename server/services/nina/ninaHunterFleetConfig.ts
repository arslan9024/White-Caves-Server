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
 * Live Active Fleet (7 accounts with live LevelDB sessions > 1 GB):
 *   session-971505760056  ~ 80 MB  (Primary Master + Hunter)
 *   session-971505110636  ~100 MB  (Hunter SIM 03)
 *   session-971563616136  ~ 70 MB  (Master-11 / Hunter)
 *   session-971589969886  ~ 70 MB  (Hunter SIM 04)
 *   session-971559156636  ~ 32 MB  (Hunter SIM 06)
 *   session-971553633595  ~  1 MB  (Hunter SIM 05 — warming up)
 *   session-971503869886  ~  5 MB  (Hunter SIM 02 — warming up)
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

export interface HunterAccount {
  id: string;
  phoneNumber: string;
  digits: string;
  displayName: string;
  sessionName: string;
  isPrimaryMaster: boolean;
  /** Estimated LevelDB session size (KB) — proxy for history richness */
  sessionSizeKB: number;
  /** Anti-ban hourly cap (from 7-day SIM warmup policy) */
  hourlyCap: number;
  /** New-conversation daily limit (from anti-ban config) */
  dailyNewConvLimit: number;
}

/** All 7 live authenticated WhatsApp accounts — all serve as HUNTERS */
export const NINA_HUNTER_FLEET: HunterAccount[] = [
  {
    id: 'sim-01-master',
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
    id: 'sim-03-hunter',
    phoneNumber: '+971505110636',
    digits: '971505110636',
    displayName: 'Hunter SIM 03 — DH2 Discovery',
    sessionName: 'session-971505110636',
    isPrimaryMaster: false,
    sessionSizeKB: 101338,
    hourlyCap: 18,
    dailyNewConvLimit: 12,
  },
  {
    id: 'master-11',
    phoneNumber: '+971563616136',
    digits: '971563616136',
    displayName: 'Master Closer SIM 11 — DH2 Closer',
    sessionName: 'session-971563616136',
    isPrimaryMaster: false,
    sessionSizeKB: 69719,
    hourlyCap: 18,
    dailyNewConvLimit: 12,
  },
  {
    id: 'sim-04-hunter',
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
    id: 'sim-06-hunter',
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
    id: 'sim-05-hunter',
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
    id: 'sim-02-hunter',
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

export const PRIMARY_MASTER_ACCOUNT = NINA_HUNTER_FLEET.find((a: any) => a.isPrimaryMaster)!;

/** Total fleet daily new-conversation capacity */
export function fleetDailyCapacity(): number {
  return NINA_HUNTER_FLEET.reduce((sum: any, a: any) => sum + a.dailyNewConvLimit, 0);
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
  totalOwners: number
): Map<string, number[]> {
  const distribution = new Map<string, number[]>(
    NINA_HUNTER_FLEET.map((a: any) => [a.id, []])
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
