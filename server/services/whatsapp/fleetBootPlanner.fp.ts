// server/services/whatsapp/fleetBootPlanner.fp.ts (< 350 lines | AEG-042 & AEG-046)

import { SECONDARY_BATCH_SIZE } from './fleetBoot.constants.js';
import { isSovereignMasterPhone } from './fleet/fleetCanonicalIndex.fp.js';

export interface FleetBootSortableSim {
  readonly phoneDigits: string;
  readonly phoneNumber?: string;
  readonly role?: string;
  readonly isPrimaryMaster?: boolean;
  readonly status?: string;
  readonly disconnectedAt?: string | null;
}

const INACTIVE_BOOT_STATUSES = new Set(['DISCONNECTED', 'RETIRED', 'LOGGED_OUT', 'UNPAIRED']);

export function filterActiveBootSims<T extends FleetBootSortableSim>(sims: readonly T[]): readonly T[] {
  return sims.filter((sim) => {
    if (sim.isPrimaryMaster || sim.role?.toUpperCase() === 'MASTER' || isSovereignMasterPhone(sim.phoneDigits)) {
      return true;
    }
    const status = (sim.status ?? '').toUpperCase();
    if (status && INACTIVE_BOOT_STATUSES.has(status)) return false;
    return !sim.disconnectedAt;
  });
}

export interface PartitionedFleet<T extends FleetBootSortableSim> {
  readonly master: T | null;
  readonly secondary: readonly T[];
}

function getSecondaryTierWeight(sim: FleetBootSortableSim): number {
  const role = (sim.role ?? '').toUpperCase();
  const phone = sim.phoneNumber ?? sim.phoneDigits;
  if (phone.endsWith('6136') || role === 'CLOSER') return 0;
  if (role === 'AGENT' || role === 'EMPLOYEE') return 1;
  return 2;
}

export function partitionMasterAndSecondary<T extends FleetBootSortableSim>(
  sims: readonly T[],
): PartitionedFleet<T> {
  let master: T | null = null;
  const secondary: T[] = [];
  for (const sim of sims) {
    if (
      !master &&
      (sim.isPrimaryMaster || sim.role?.toUpperCase() === 'MASTER' || isSovereignMasterPhone(sim.phoneDigits))
    ) {
      master = sim;
    } else {
      secondary.push(sim);
    }
  }
  return { master, secondary };
}

export function sortSecondaryByPriority<T extends FleetBootSortableSim>(
  sims: readonly T[],
): readonly T[] {
  return [...sims].sort((a, b) => {
    const weightDiff = getSecondaryTierWeight(a) - getSecondaryTierWeight(b);
    if (weightDiff !== 0) return weightDiff;
    return a.phoneDigits.localeCompare(b.phoneDigits);
  });
}

export function orderBootFleetDeterministic<T extends FleetBootSortableSim>(
  sims: readonly T[],
): readonly T[] {
  const { master, secondary } = partitionMasterAndSecondary(sims);
  const sortedSecondary = [...secondary].sort((a, b) => a.phoneDigits.localeCompare(b.phoneDigits));
  return master ? [master, ...sortedSecondary] : sortedSecondary;
}

export function resolveBootSlotIndex<T extends { readonly phoneDigits: string }>(
  orderedSims: readonly T[],
  phoneDigits: string,
): number {
  return orderedSims.findIndex((item) => item.phoneDigits === phoneDigits);
}

export function chunkSecondaryBatches<T>(
  sims: readonly T[],
  batchSize = SECONDARY_BATCH_SIZE,
): readonly (readonly T[])[] {
  const size = Math.max(1, Math.min(3, Math.floor(batchSize)));
  const batches: T[][] = [];
  for (let i = 0; i < sims.length; i += size) {
    batches.push(sims.slice(i, i + size));
  }
  return batches;
}

export function computeJitterMs(index: number, minMs: number, maxMs: number): number {
  const span = Math.max(0, maxMs - minMs);
  const ratio = ((index * 37) % 100) / 100;
  return Math.round(minMs + span * ratio);
}
