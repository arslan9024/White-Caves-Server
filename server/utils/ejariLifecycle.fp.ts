/**
 * Pure FP Ejari Lifecycle State Machine (Fix 53)
 * Zero I/O imports (AEG-046).
 */

export type EjariStatus = 'draft' | 'submitted' | 'registered' | 'renewal_due' | 'expired';

export interface EjariState {
  status: EjariStatus;
  ejariNumber?: string;
  registeredAtIso?: string;
  expiresAtIso?: string;
}

export type EjariTransitionResult =
  | { ok: true; state: EjariState }
  | { ok: false; code: 422; error: string };

const EJARI_TRANSITIONS: Record<EjariStatus, readonly EjariStatus[]> = {
  draft: ['submitted'],
  submitted: ['registered', 'draft'],
  registered: ['renewal_due', 'expired'],
  renewal_due: ['registered', 'expired'],
  expired: ['draft'],
};

export function transitionEjariStatus(
  current: EjariState,
  nextStatus: EjariStatus,
  meta?: { ejariNumber?: string; nowIso?: string; expiresAtIso?: string }
): EjariTransitionResult {
  const allowed = EJARI_TRANSITIONS[current.status] ?? [];
  if (!allowed.includes(nextStatus)) {
    return {
      ok: false,
      code: 422,
      error: `Invalid Ejari transition: ${current.status} -> ${nextStatus}`,
    };
  }
  if (nextStatus === 'registered' && !meta?.ejariNumber && !current.ejariNumber) {
    return {
      ok: false,
      code: 422,
      error: 'Ejari number is required to transition to registered',
    };
  }
  return {
    ok: true,
    state: {
      status: nextStatus,
      ejariNumber: meta?.ejariNumber ?? current.ejariNumber,
      registeredAtIso:
        nextStatus === 'registered' ? (meta?.nowIso ?? current.registeredAtIso) : current.registeredAtIso,
      expiresAtIso: meta?.expiresAtIso ?? current.expiresAtIso,
    },
  };
}
