// server/services/whatsapp/fleet.types.ts
/**
 * Canonical types for WhatsApp Fleet persistence, promotion, and reconciliation (AEG-042).
 */
export interface PromoteSimReadyResult {
  ok: boolean;
  status: 'READY';
  simId: string;
  sessionId: string;
  deviceLinked: boolean;
  updatedAt: string;
}

export interface ReconcileSessionResult {
  ok: boolean;
  status: 'READY' | 'NEEDS_PAIRING';
  sessionId: string;
  reconciled: boolean;
}
