/**
 * masterPairingProbe.ts — OOP probe for session-master recovery and 8-digit pairing fallback.
 * AEG-042 (<350 lines), AEG-046 (OOP service), AEG-043-P (masked status only).
 */

import {
  assertFullSessionId,
  assertMaskedPhone,
  assertPairingCodeFormat,
  assertValidStateTransition,
  parseHttp429Cooldown,
} from './fleetSmokeAssertions.fp.js';

export interface MasterProbeResult {
  readonly sessionId: string;
  readonly status: string;
  readonly maskedPhone: string;
  readonly pairingCode?: string;
  readonly rateLimited: boolean;
}

interface FleetHealthPayload {
  readonly master?: {
    readonly sessionId?: string;
    readonly status?: string;
    readonly maskedPhone?: string;
  };
  readonly sessions?: Array<{
    readonly sessionId?: string;
    readonly status?: string;
    readonly maskedPhone?: string;
  }>;
}

export class MasterPairingProbe {
  private readonly baseUrl: string;
  private readonly pollIntervalMs: number;
  private readonly maxPolls: number;

  public constructor(baseUrl = 'http://localhost:5000', pollIntervalMs = 1000, maxPolls = 10) {
    this.baseUrl = baseUrl;
    this.pollIntervalMs = pollIntervalMs;
    this.maxPolls = maxPolls;
  }

  public async run(): Promise<MasterProbeResult> {
    const recoverRes = await fetch(`${this.baseUrl}/api/whatsapp/fleet/master/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!recoverRes.ok && recoverRes.status !== 202 && recoverRes.status !== 409) {
      throw new Error(`POST /api/whatsapp/fleet/master/recover failed with HTTP ${recoverRes.status}`);
    }

    let currentStatus = 'RECOVERING';
    let sessionId = 'session-master';
    let maskedPhone = '***0056';

    for (let attempt = 0; attempt < this.maxPolls; attempt += 1) {
      const health = await this.fetchHealth();
      const master = health.master ?? health.sessions?.find((s) => s.sessionId === 'session-master');
      if (master?.sessionId) {
        assertFullSessionId(master.sessionId);
        sessionId = master.sessionId;
      }
      if (master?.maskedPhone) {
        assertMaskedPhone(master.maskedPhone);
        maskedPhone = master.maskedPhone;
      }
      if (master?.status) {
        assertValidStateTransition(currentStatus, master.status);
        currentStatus = master.status;
      }
      if (currentStatus === 'READY' || currentStatus === 'NEEDS_PAIRING') {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, this.pollIntervalMs));
    }

    console.info(`[MasterPairingProbe] ${sessionId} (${maskedPhone}) status=${currentStatus}`);

    if (currentStatus === 'NEEDS_PAIRING') {
      return this.requestMasterPairing(sessionId, maskedPhone, currentStatus);
    }

    return { sessionId, status: currentStatus, maskedPhone, rateLimited: false };
  }

  private async fetchHealth(): Promise<FleetHealthPayload> {
    const res = await fetch(`${this.baseUrl}/api/whatsapp/fleet/health`);
    if (!res.ok) {
      throw new Error(`GET /api/whatsapp/fleet/health failed with HTTP ${res.status}`);
    }
    return (await res.json()) as FleetHealthPayload;
  }

  private async requestMasterPairing(
    sessionId: string,
    maskedPhone: string,
    status: string,
  ): Promise<MasterProbeResult> {
    const pairRes = await fetch(`${this.baseUrl}/api/whatsapp/fleet/master/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const body = (await pairRes.json().catch(() => ({}))) as Record<string, unknown>;
    const cooldown = parseHttp429Cooldown(pairRes.status, body, pairRes.headers.get('retry-after'));

    if (cooldown.isRateLimited) {
      console.info(`[MasterPairingProbe] ${sessionId} (${maskedPhone}) HTTP 429 cooldown=${cooldown.retryAfterSeconds}s`);
      return { sessionId, status, maskedPhone, rateLimited: true };
    }

    if (!pairRes.ok) {
      throw new Error(`POST /api/whatsapp/fleet/master/pair failed with HTTP ${pairRes.status}`);
    }

    const code = typeof body.code === 'string'
      ? body.code
      : typeof body.pairingCode === 'string'
        ? body.pairingCode
        : '';
    assertPairingCodeFormat(code);
    console.info(`[MasterPairingProbe] ${sessionId} (${maskedPhone}) pairingCode=******** (verified)`);
    return { sessionId, status, maskedPhone, pairingCode: code, rateLimited: false };
  }
}
