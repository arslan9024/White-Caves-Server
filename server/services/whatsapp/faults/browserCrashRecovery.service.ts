import { maskFaultPayload } from './faultTaxonomy.fp.js';

export type BrowserRecoveryStage = 'INITIALIZING' | 'SYNCING' | 'READY' | 'FAILED';

export interface BrowserCrashRecoveryDeps {
  maxAttempts?: number;
  baseDelayMs?: number;
  relaunchClient: (phoneDigits: string) => Promise<void>;
  emitSocket?: (event: string, payload: Record<string, unknown>) => void;
  sleep?: (ms: number) => Promise<void>;
}

export interface BrowserCrashRecoveryResult {
  ok: boolean;
  status: 'RECOVERED' | 'IN_FLIGHT_SKIPPED' | 'MAX_ATTEMPTS_EXHAUSTED';
  attempts: number;
  error?: string;
}

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_BASE_DELAY_MS = 1000;

/**
 * OOP Fault Handler — Headless Chromium / Puppeteer Crash & Bounded Restart.
 */
export class BrowserCrashRecoveryService {
  private readonly maxAttempts: number;
  private readonly baseDelayMs: number;
  private readonly relaunchClient: (phoneDigits: string) => Promise<void>;
  private readonly emitSocket?: (event: string, payload: Record<string, unknown>) => void;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly inFlight = new Set<string>();

  constructor(deps: BrowserCrashRecoveryDeps) {
    this.maxAttempts = deps.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    this.baseDelayMs = deps.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
    this.relaunchClient = deps.relaunchClient;
    this.emitSocket = deps.emitSocket;
    this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  isRecovering(phoneDigits: string): boolean {
    return this.inFlight.has(phoneDigits);
  }

  async recoverFromCrash(
    phoneDigits: string,
    rawPhone?: string | null,
    err?: Error,
  ): Promise<BrowserCrashRecoveryResult> {
    if (this.inFlight.has(phoneDigits)) {
      return { ok: true, status: 'IN_FLIGHT_SKIPPED', attempts: 0 };
    }

    this.inFlight.add(phoneDigits);
    let lastError: string | undefined;

    try {
      this.emitSocket?.('whatsapp:fleet:fault', {
        ...maskFaultPayload(phoneDigits, rawPhone, {
          faultCode: 'BROWSER_CRASH',
          requiresRelink: false,
          message: err?.message ?? 'Headless browser disconnected',
        }),
        stage: 'INITIALIZING' satisfies BrowserRecoveryStage,
        attempt: 0,
        maxAttempts: this.maxAttempts,
      });

      for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
        try {
          this.emitSocket?.('whatsapp:fleet:update', {
            phoneDigits,
            stage: 'INITIALIZING' satisfies BrowserRecoveryStage,
            attempt,
            maxAttempts: this.maxAttempts,
          });

          await this.relaunchClient(phoneDigits);

          this.emitSocket?.('whatsapp:fleet:update', {
            phoneDigits,
            stage: 'SYNCING' satisfies BrowserRecoveryStage,
            attempt,
            maxAttempts: this.maxAttempts,
          });

          this.emitSocket?.('whatsapp:fleet:recovered', {
            ...maskFaultPayload(phoneDigits, rawPhone, {
              faultCode: 'BROWSER_CRASH',
              requiresRelink: false,
              message: `Browser recovered on attempt ${attempt}/${this.maxAttempts}`,
            }),
            stage: 'READY' satisfies BrowserRecoveryStage,
            attempt,
          });

          return { ok: true, status: 'RECOVERED', attempts: attempt };
        } catch (attemptErr) {
          lastError = attemptErr instanceof Error ? attemptErr.message : String(attemptErr);
          if (attempt < this.maxAttempts) {
            const delayMs = this.baseDelayMs * 2 ** (attempt - 1);
            await this.sleep(delayMs);
          }
        }
      }

      this.emitSocket?.('whatsapp:fleet:fault', {
        ...maskFaultPayload(phoneDigits, rawPhone, {
          faultCode: 'BROWSER_CRASH',
          requiresRelink: false,
          message: lastError ?? 'Browser crash recovery exhausted',
        }),
        stage: 'FAILED' satisfies BrowserRecoveryStage,
        attempt: this.maxAttempts,
        maxAttempts: this.maxAttempts,
      });

      return {
        ok: false,
        status: 'MAX_ATTEMPTS_EXHAUSTED',
        attempts: this.maxAttempts,
        error: lastError,
      };
    } finally {
      this.inFlight.delete(phoneDigits);
    }
  }
}
