/**
 * masterRecoveryErrors.fp.ts — Pure functional error classification and
 * bounded timeout helpers for Master SIM recovery.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts) | AEG-043-P (masked IDs)
 */

/**
 * Masks a SIM phone number or ID to `***XXXX` per AEG-043-P.
 */
export function maskSimPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length <= 4) {
    return `***${digits || '0000'}`;
  }
  return `***${digits.slice(-4)}`;
}

export type MasterRecoveryErrorCode =
  | 'LOCKED_PROFILE'
  | 'BROWSER_LAUNCH_FAILED'
  | 'AUTH_FAILURE'
  | 'TIMEOUT'
  | 'NO_VALID_SNAPSHOT'
  | 'MASTER_NOT_CONFIGURED';

export interface StructuredMasterRecoveryError {
  ok: false;
  code: MasterRecoveryErrorCode;
  message: string;
  phoneDigits: string;
  httpStatus: 404 | 409 | 500 | 504;
}

export const MASTER_RECOVERY_TIMEOUT_MS = 45_000;

export function classifyMasterRecoveryError(
  err: unknown,
  rawPhone: string,
): StructuredMasterRecoveryError {
  const masked = maskSimPhone(rawPhone);
  const rawMsg = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = rawMsg.toLowerCase();

  if (lower.includes('timeout') || lower.includes('timed out')) {
    return {
      ok: false,
      code: 'TIMEOUT',
      message: `Master SIM ${masked} initialization timed out`,
      phoneDigits: masked,
      httpStatus: 504,
    };
  }

  if (
    lower.includes('auth_failure') ||
    lower.includes('logged_out') ||
    lower.includes('session revoked') ||
    lower.includes('unauthorized')
  ) {
    return {
      ok: false,
      code: 'AUTH_FAILURE',
      message: `Session revoked by WhatsApp for ${masked}`,
      phoneDigits: masked,
      httpStatus: 409,
    };
  }

  if (
    lower.includes('singleton') ||
    lower.includes('ebusy') ||
    lower.includes('lock') ||
    lower.includes('already running')
  ) {
    return {
      ok: false,
      code: 'LOCKED_PROFILE',
      message: `Chromium profile locked for ${masked}`,
      phoneDigits: masked,
      httpStatus: 409,
    };
  }

  if (lower.includes('no valid snapshot') || lower.includes('enoent')) {
    return {
      ok: false,
      code: 'NO_VALID_SNAPSHOT',
      message: `No valid backup snapshot found for ${masked}`,
      phoneDigits: masked,
      httpStatus: 404,
    };
  }

  return {
    ok: false,
    code: 'BROWSER_LAUNCH_FAILED',
    message: `Browser launch failed for ${masked}: ${rawMsg.slice(0, 140)}`,
    phoneDigits: masked,
    httpStatus: 500,
  };
}

export async function withRecoveryTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number = MASTER_RECOVERY_TIMEOUT_MS,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Master recovery timeout after ${timeoutMs}ms`));
        }, timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
