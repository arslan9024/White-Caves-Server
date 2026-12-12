/**
 * Pure FP Viewing Scheduler & Calendar Conflict Guard (Point 31).
 * Prevents double-booking field agents across DH2 clusters with a 15-minute travel buffer.
 */

export interface ViewingSlot {
  startIso: string;
  endIso: string;
  cluster: string;
}

export const DH2_CLUSTER_TRAVEL_BUFFER_MS = 15 * 60 * 1000;

export function hasViewingConflict(
  existingSlots: readonly ViewingSlot[],
  candidate: ViewingSlot
): boolean {
  const candStart = new Date(candidate.startIso).getTime();
  const candEnd = new Date(candidate.endIso).getTime();
  if (!Number.isFinite(candStart) || !Number.isFinite(candEnd) || candEnd <= candStart) {
    return true;
  }

  return existingSlots.some((slot) => {
    const slotStart = new Date(slot.startIso).getTime();
    const slotEnd = new Date(slot.endIso).getTime();
    const buffer = slot.cluster.trim().toLowerCase() === candidate.cluster.trim().toLowerCase()
      ? 0
      : DH2_CLUSTER_TRAVEL_BUFFER_MS;
    return candStart < slotEnd + buffer && candEnd + buffer > slotStart;
  });
}
