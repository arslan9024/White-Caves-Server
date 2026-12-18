// server/services/whatsapp/abortReason.fp.ts (< 350 lines | AEG-042, AEG-046)
// Pure FP helpers for scoped AbortController/AbortSignal error normalization.

/**
 * Creates an Error with `name = 'AbortError'` and an explicit, non-empty message
 * so Node, Puppeteer, and Fetch never emit raw `"signal is aborted without reason"`.
 */
export function createScopedAbortError(scope: string, detail?: string): Error {
  const cleanScope = scope.trim() || 'UNKNOWN_SCOPE';
  const suffix = detail && detail.trim().length > 0 ? `: ${detail.trim()}` : '';
  const err = new Error(`WA_ABORT:${cleanScope}${suffix}`);
  err.name = 'AbortError';
  return err;
}

/**
 * Safely extracts a human-readable abort reason from an AbortSignal,
 * handling Error, string, or undefined without throwing.
 */
export function extractAbortReason(
  signal: AbortSignal | undefined,
  fallbackScope: string
): string {
  if (!signal) return `WA_ABORT:${fallbackScope}`;
  const reason: unknown = signal.reason;
  if (reason instanceof Error) {
    return reason.message || `WA_ABORT:${fallbackScope}`;
  }
  if (typeof reason === 'string' && reason.trim().length > 0) {
    return reason.trim();
  }
  return `WA_ABORT:${fallbackScope}`;
}

/**
 * Detects whether an unknown thrown value represents an expected AbortError
 * or `"signal is aborted"` lifecycle cancellation.
 */
export function isExpectedAbortError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof Error) {
    if (err.name === 'AbortError' || err.name === 'TimeoutError') return true;
    const msg = err.message.toLowerCase();
    return (
      msg.includes('signal is aborted') ||
      msg.includes('wa_abort:') ||
      msg.includes('superseded_by_new_pairing') ||
      msg.includes('aborted without reason')
    );
  }
  if (typeof err === 'string') {
    const lower = err.toLowerCase();
    return lower.includes('signal is aborted') || lower.includes('wa_abort:');
  }
  return false;
}
