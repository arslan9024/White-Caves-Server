// server/services/whatsapp/pairingCode.service.ts (< 350 lines | AEG-042 & AEG-046)
import {
  formatPairingCacheEntry,
  parsePairingRateLimitError,
  sanitizePhoneForPairing,
  type PairingCacheEntry,
} from './pairingHelpers.fp';
import { SessionTeardownService, type ActiveClientHandle } from './sessionTeardown.service';

export interface PairingClientPort extends ActiveClientHandle {
  requestPairingCode(phoneNumber: string): Promise<string>;
}

export interface PairingRequest {
  readonly phoneDigits: string;
  readonly rawPhone: string;
  readonly simStatus: 'ACTIVE' | 'DISCONNECTED' | 'UNDER_REVIEW';
  readonly forceFreshPair?: boolean;
}

export type PairingOutcome =
  | { readonly ok: true; readonly status: 200; readonly entry: PairingCacheEntry }
  | { readonly ok: false; readonly status: 400 | 409 | 429 | 500; readonly error: string; readonly retryAfterSeconds?: number };

export class PairingCodeService {
  private readonly cache = new Map<string, PairingCacheEntry>();

  constructor(
    private readonly teardownService = new SessionTeardownService(),
    private readonly ttlMs = 180_000
  ) {}

  public async requestCode(
    req: PairingRequest,
    clientFactory: () => Promise<PairingClientPort>
  ): Promise<PairingOutcome> {
    if (req.simStatus === 'UNDER_REVIEW') {
      return {
        ok: false,
        status: 409,
        error: `SIM ${req.phoneDigits} is UNDER_REVIEW; pairing disabled to prevent vendor ban.`,
      };
    }

    let sanitizedPhone: string;
    try {
      sanitizedPhone = sanitizePhoneForPairing(req.rawPhone);
    } catch (err) {
      return {
        ok: false,
        status: 400,
        error: err instanceof Error ? err.message : 'INVALID_PHONE',
      };
    }

    if (req.forceFreshPair) {
      await this.teardownService.teardown(req.phoneDigits);
    }

    try {
      const client = await clientFactory();
      const code = await client.requestPairingCode(sanitizedPhone);
      const entry = formatPairingCacheEntry(req.phoneDigits, code, this.ttlMs);
      this.cache.set(req.phoneDigits, entry);
      return { ok: true, status: 200, entry };
    } catch (err) {
      const rateLimit = parsePairingRateLimitError(err);
      if (rateLimit.isRateLimited) {
        return {
          ok: false,
          status: 429,
          error: rateLimit.message,
          retryAfterSeconds: rateLimit.retryAfterSeconds,
        };
      }
      return {
        ok: false,
        status: 500,
        error: err instanceof Error ? err.message : 'PAIRING_FAILED',
      };
    }
  }

  public getCachedCode(phoneDigits: string): PairingCacheEntry | null {
    return this.cache.get(phoneDigits) ?? null;
  }
}
