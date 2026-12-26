/**
 * fleetPairing.service.ts — 8-Digit Pairing & Active Pairing State Tracker.
 * Manages `activePairingSimIds`, `masterPairingCode`, and HTTP 429 cooldown enforcement.
 * AEG-042 (<350 lines) | AEG-046 (OOP service)
 */

import { whatsAppFleetPersistenceService } from '../WhatsAppFleetPersistenceService.js';
import { FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';

export interface PairingRequestResult {
  simId: string;
  accepted: boolean;
  statusCode: 200 | 429;
  pairingCode: string | null;
  retryAfterSec: number;
}

export class FleetPairingService {
  private readonly activePairingSimIds = new Set<string>();
  private readonly cooldownUntilMs = new Map<string, number>();
  private masterPairingCode: string | null = null;

  constructor(private readonly cooldownMs = 30_000) {}

  getActivePairingSimIds(): string[] {
    return Array.from(this.activePairingSimIds);
  }

  getMasterPairingCode(): string | null {
    return this.masterPairingCode;
  }

  clearCooldown(simId: string): void {
    this.cooldownUntilMs.delete(simId);
  }

  async requestPairing(
    simId: string,
    generateCode: (simId: string) => Promise<string | null>,
    nowMs = Date.now(),
    forceRefresh = false,
  ): Promise<PairingRequestResult> {
    if (forceRefresh) {
      this.cooldownUntilMs.delete(simId);
    } else if (!this.cooldownUntilMs.has(simId)) {
      const hydrated = await whatsAppFleetPersistenceService.hydrateSessionMetadata(simId).catch(() => null);
      if (hydrated?.rateLimitedUntil && hydrated.rateLimitedUntil.getTime() > nowMs) {
        this.cooldownUntilMs.set(simId, hydrated.rateLimitedUntil.getTime());
      }
    }
    const until = this.cooldownUntilMs.get(simId) ?? 0;
    if (until > nowMs) {
      return {
        simId,
        accepted: false,
        statusCode: 429,
        pairingCode: null,
        retryAfterSec: Math.ceil((until - nowMs) / 1000),
      };
    }

    this.activePairingSimIds.add(simId);
    const nextCooldownUntil = nowMs + this.cooldownMs;
    this.cooldownUntilMs.set(simId, nextCooldownUntil);
    void whatsAppFleetPersistenceService
      .recordLifecycleEvent({
        sessionId: simId,
        simId,
        eventType: 'QR_ISSUED',
        rateLimitedUntil: new Date(nextCooldownUntil),
      })
      .catch(() => undefined);

    try {
      const code = await generateCode(simId);
      if (simId === FLEET_MASTER_SESSION_ID || simId.endsWith('0056')) {
        this.masterPairingCode = code;
      }
      return {
        simId,
        accepted: true,
        statusCode: 200,
        pairingCode: code,
        retryAfterSec: 0,
      };
    } finally {
      this.activePairingSimIds.delete(simId);
    }
  }
}
