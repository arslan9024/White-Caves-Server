/**
 * Pure FP Unit Status Transition & Optimistic Concurrency Guard (Fix 51-52)
 * Zero I/O imports (AEG-046).
 */

export type UnitStatus = 'available' | 'reserved' | 'leased';

export interface UnitTransitionInput {
  currentStatus: UnitStatus;
  nextStatus: UnitStatus;
  expectedVersion: number;
  actualVersion: number;
}

export type UnitTransitionResult =
  | { ok: true; status: UnitStatus; version: number }
  | { ok: false; code: 409 | 422; error: string };

const ALLOWED_TRANSITIONS: Record<UnitStatus, readonly UnitStatus[]> = {
  available: ['reserved'],
  reserved: ['leased', 'available'],
  leased: ['available'],
};

export function transitionUnitStatus(input: UnitTransitionInput): UnitTransitionResult {
  if (input.expectedVersion !== input.actualVersion) {
    return {
      ok: false,
      code: 409,
      error: `Optimistic concurrency conflict: expected v${input.expectedVersion}, actual v${input.actualVersion}`,
    };
  }
  const allowed = ALLOWED_TRANSITIONS[input.currentStatus] ?? [];
  if (!allowed.includes(input.nextStatus)) {
    return {
      ok: false,
      code: 422,
      error: `Invalid unit status transition: ${input.currentStatus} -> ${input.nextStatus}`,
    };
  }
  return {
    ok: true,
    status: input.nextStatus,
    version: input.actualVersion + 1,
  };
}
