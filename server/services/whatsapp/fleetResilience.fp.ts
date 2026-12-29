// server/services/whatsapp/fleetResilience.fp.ts (< 350 lines | AEG-042 & AEG-046)
export interface ProbationQuota {
  readonly isProbation: boolean;
  readonly mode: 'PROBATION_2X_STRICT' | 'STANDARD';
  readonly delayMultiplier: number;
  readonly dailyOutboundCap: number;
  readonly endsAtIso: string;
}

export interface VaultMeta {
  readonly generation: 1 | 2 | 3;
  readonly archivePath: string;
  readonly checksum: string;
  readonly expectedChecksum: string;
  readonly sizeBytes: number;
  readonly createdAtIso: string;
}

export interface StaggeredBootEntry {
  readonly phoneDigits: string;
  readonly delayMs: number;
}

const PROBATION_WINDOW_MS = 72 * 60 * 60 * 1000;

export function computeProbationQuota(
  pairedAtIso: string,
  nowMs: number = Date.now()
): ProbationQuota {
  const pairedMs = Date.parse(pairedAtIso);
  const endsAtMs = (Number.isNaN(pairedMs) ? nowMs : pairedMs) + PROBATION_WINDOW_MS;
  const isProbation = nowMs < endsAtMs;
  return Object.freeze({
    isProbation,
    mode: isProbation ? 'PROBATION_2X_STRICT' : 'STANDARD',
    delayMultiplier: isProbation ? 2 : 1,
    dailyOutboundCap: isProbation ? 25 : 100,
    endsAtIso: new Date(endsAtMs).toISOString(),
  });
}

export function selectBestVaultSnapshot(snapshots: readonly VaultMeta[]): VaultMeta | null {
  const valid = snapshots
    .filter(
      (s) =>
        s.sizeBytes > 0 &&
        s.checksum.length > 0 &&
        s.checksum === s.expectedChecksum
    )
    .sort((a, b) => a.generation - b.generation);
  return valid[0] ?? null;
}

export function buildStaggeredBootSchedule(
  phoneDigitsList: readonly string[],
  intervalMs: number = 12_000
): readonly StaggeredBootEntry[] {
  return Object.freeze(
    phoneDigitsList.map((phoneDigits, index) => ({
      phoneDigits,
      delayMs: index * intervalMs,
    }))
  );
}
