/**
 * secondarySimRecoveryProbe.ts — OOP probe for dynamic secondary SIM discovery, recovery, and pairing.
 * AEG-042 (<350 lines), AEG-046 (OOP service), AEG-043-P (zero hardcoded numbers).
 */

import { FLEET_MASTER_PHONE_DIGITS } from '../../../server/services/whatsapp/fleet.constants.js';
import {
  maskMsisdnAeg043p,
  normalizePhoneDigits,
} from '../../../server/services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
import {
  assertFullSessionId,
  assertMaskedPhone,
  assertPairingCodeFormat,
  parseHttp429Cooldown,
} from './fleetSmokeAssertions.fp.js';

export interface SecondarySimRecord {
  readonly id?: string;
  readonly phoneDigits?: string;
  readonly sessionId?: string;
  readonly maskedPhone?: string;
  readonly status?: string;
}

export interface SecondaryProbeResult {
  readonly phoneDigits: string;
  readonly sessionId: string;
  readonly maskedPhone: string;
  readonly status: string;
  readonly rateLimited: boolean;
}

export class SecondarySimRecoveryProbe {
  private readonly baseUrl: string;

  public constructor(baseUrl = 'http://localhost:5000') {
    this.baseUrl = baseUrl;
  }

  public async run(): Promise<SecondaryProbeResult[]> {
    const sims = await this.discoverSecondarySims();
    console.info(`[SecondarySimRecoveryProbe] Discovered ${sims.length} secondary SIM(s)`);

    const results: SecondaryProbeResult[] = [];
    for (const sim of sims) {
      const rawDigits = sim.phoneDigits ?? sim.id ?? '';
      const phoneDigits = normalizePhoneDigits(rawDigits) ?? '';
      if (!phoneDigits || phoneDigits === FLEET_MASTER_PHONE_DIGITS) {
        continue;
      }
      const sessionId = sim.sessionId ?? `session-${phoneDigits}`;
      assertFullSessionId(sessionId);
      const maskedPhone = sim.maskedPhone ?? maskMsisdnAeg043p(phoneDigits);
      assertMaskedPhone(maskedPhone);

      const recoverRes = await fetch(`${this.baseUrl}/api/whatsapp/fleet/${encodeURIComponent(phoneDigits)}/recover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const recoverBody = (await recoverRes.json().catch(() => ({}))) as Record<string, unknown>;
      const errorMsg = typeof recoverBody.error === 'string' ? recoverBody.error : '';
      if (errorMsg.includes('Invalid sessionId format: ses')) {
        throw new Error(`Regression detected for ${maskedPhone}: ${errorMsg}`);
      }

      const status = typeof recoverBody.status === 'string' ? recoverBody.status : (sim.status ?? 'RECOVERING');
      console.info(`[SecondarySimRecoveryProbe] ${sessionId} (${maskedPhone}) recover status=${status}`);

      if (status === 'NEEDS_PAIRING') {
        const pairResult = await this.requestSimPairing(phoneDigits, sessionId, maskedPhone, status);
        results.push(pairResult);
      } else {
        results.push({ phoneDigits, sessionId, maskedPhone, status, rateLimited: false });
      }
    }

    return results;
  }

  private async discoverSecondarySims(): Promise<SecondarySimRecord[]> {
    const res = await fetch(`${this.baseUrl}/api/whatsapp/fleet/sims`);
    if (res.status === 404) {
      return [];
    }
    if (!res.ok) {
      throw new Error(`GET /api/whatsapp/fleet/sims failed with HTTP ${res.status}`);
    }
    const payload = (await res.json()) as { sims?: SecondarySimRecord[]; data?: SecondarySimRecord[] } | SecondarySimRecord[];
    if (Array.isArray(payload)) {
      return payload;
    }
    return payload.sims ?? payload.data ?? [];
  }

  private async requestSimPairing(
    phoneDigits: string,
    sessionId: string,
    maskedPhone: string,
    status: string,
  ): Promise<SecondaryProbeResult> {
    const pairRes = await fetch(`${this.baseUrl}/api/whatsapp/fleet/${encodeURIComponent(phoneDigits)}/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const body = (await pairRes.json().catch(() => ({}))) as Record<string, unknown>;
    const cooldown = parseHttp429Cooldown(pairRes.status, body, pairRes.headers.get('retry-after'));

    if (cooldown.isRateLimited) {
      console.info(`[SecondarySimRecoveryProbe] ${sessionId} (${maskedPhone}) HTTP 429 cooldown=${cooldown.retryAfterSeconds}s`);
      return { phoneDigits, sessionId, maskedPhone, status, rateLimited: true };
    }
    if (!pairRes.ok) {
      throw new Error(`POST /api/whatsapp/fleet/${maskedPhone}/pair failed with HTTP ${pairRes.status}`);
    }

    const code = typeof body.code === 'string'
      ? body.code
      : typeof body.pairingCode === 'string'
        ? body.pairingCode
        : '';
    assertPairingCodeFormat(code);
    console.info(`[SecondarySimRecoveryProbe] ${sessionId} (${maskedPhone}) pairingCode=******** (verified)`);
    return { phoneDigits, sessionId, maskedPhone, status, rateLimited: false };
  }
}
