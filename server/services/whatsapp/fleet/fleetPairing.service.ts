/**
 * fleetPairing.service.ts — 8-Digit Pairing & Active Pairing State Tracker.
 * Manages `activePairingPhoneDigits`, `masterPairingCode`, and HTTP 429 cooldown enforcement.
 * AEG-042 (<350 lines) | AEG-046 (OOP service)
 */

import { whatsAppFleetPersistenceService } from '../WhatsAppFleetPersistenceService.js';
import { formatPhoneSessionId, isSovereignMasterPhone, normalizePhoneDigits } from './fleetCanonicalIndex.fp.js';

export interface PairingRequestResult {
  phoneDigits: string;
  accepted: boolean;
  statusCode: 200 | 429;
  pairingCode: string | null;
  retryAfterSec: number;
}

export class FleetPairingService {
  private readonly activePairingPhoneDigits = new Set<string>();
  private readonly cooldownUntilMs = new Map<string, number>();
  private masterPairingCode: string | null = null;

  constructor(private readonly cooldownMs = 30_000) {}

  getActivePairingPhoneDigits(): string[] {
    return Array.from(this.activePairingPhoneDigits);
  }

  getMasterPairingCode(): string | null {
    return this.masterPairingCode;
  }

  clearCooldown(phoneOrSession: string): void {
    const digits = normalizePhoneDigits(phoneOrSession) ?? phoneOrSession;
    this.cooldownUntilMs.delete(digits);
  }

  async requestPairing(
    phoneOrSession: string,
    generateCode: (phoneDigits: string) => Promise<string | null>,
    nowMs = Date.now(),
    forceRefresh = false,
  ): Promise<PairingRequestResult> {
    const phoneDigits = normalizePhoneDigits(phoneOrSession) ?? phoneOrSession;
    const sessionId = /^\d{7,15}$/.test(phoneDigits) ? formatPhoneSessionId(phoneDigits) : phoneOrSession;

    if (forceRefresh) {
      this.cooldownUntilMs.delete(phoneDigits);
    } else if (!this.cooldownUntilMs.has(phoneDigits)) {
      const hydrated = await whatsAppFleetPersistenceService.hydrateSessionMetadata(sessionId).catch(() => null);
      if (hydrated?.rateLimitedUntil && hydrated.rateLimitedUntil.getTime() > nowMs) {
        this.cooldownUntilMs.set(phoneDigits, hydrated.rateLimitedUntil.getTime());
      }
    }

    const until = this.cooldownUntilMs.get(phoneDigits) ?? 0;
    if (until > nowMs) {
      return {
        phoneDigits,
        accepted: false,
        statusCode: 429,
        pairingCode: null,
        retryAfterSec: Math.ceil((until - nowMs) / 1000),
      };
    }

    this.activePairingPhoneDigits.add(phoneDigits);
    const nextCooldownUntil = nowMs + this.cooldownMs;
    this.cooldownUntilMs.set(phoneDigits, nextCooldownUntil);
    void whatsAppFleetPersistenceService
      .recordLifecycleEvent({
        sessionId,
        phoneDigits,
        eventType: 'QR_ISSUED',
        rateLimitedUntil: new Date(nextCooldownUntil),
      } as Parameters<typeof whatsAppFleetPersistenceService.recordLifecycleEvent>[0])
      .catch(() => undefined);

    try {
      const code = await generateCode(phoneDigits);
      if (isSovereignMasterPhone(phoneDigits)) {
        this.masterPairingCode = code;
      }
      return {
        phoneDigits,
        accepted: true,
        statusCode: 200,
        pairingCode: code,
        retryAfterSec: 0,
      };
    } finally {
      this.activePairingPhoneDigits.delete(phoneDigits);
    }
  }
}
