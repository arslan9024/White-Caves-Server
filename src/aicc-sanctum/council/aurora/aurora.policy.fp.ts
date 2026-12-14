// src/aicc-sanctum/council/aurora/aurora.policy.fp.ts (< 350 lines | AEG-042)
export function canExecuteAuroraEulerGate(actorRole: string): boolean {
  return actorRole === 'MD' || actorRole === 'DIRECTOR' || actorRole === 'AURORA';
}
