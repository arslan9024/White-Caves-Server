/**
 * Pure FP helpers for Teardown-First WhatsApp Pairing Engine (AEG-046).
 */

export interface PairingErrorClassification {
  status: number;
  code: string;
  fallbackToQr: boolean;
}

const STALE_LOCK_FILES = new Set([
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'DevToolsActivePort',
]);

/**
 * Strips `+`, spaces, dashes, and parentheses, and validates E.164 digit length (10-15 digits).
 */
export function normalizePairingPhone(raw: string): string {
  const digits = String(raw || '').replace(/[\s+\-()]/g, '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    throw new Error(`Invalid E.164 phone number length (${digits.length} digits). Expected 10-15 digits.`);
  }
  return digits;
}

/**
 * Formats an 8-character pairing code as `XXXX-XXXX`.
 */
export function formatPairingCodeDisplay(code: string): string {
  const clean = String(code || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
  }
  return clean;
}

/**
 * Matches stale Chromium/Puppeteer lockfiles that block fresh session boot.
 */
export function isStaleLockFile(filename: string): boolean {
  const base = filename.split(/[/\\]/).pop() || filename;
  return STALE_LOCK_FILES.has(base);
}

/**
 * Returns hardened headless Chromium args for an isolated `--user-data-dir`.
 */
export function buildCleanChromiumArgs(userDataDir: string): string[] {
  return [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${userDataDir}`,
  ];
}

/**
 * Classifies WhatsApp pairing errors cleanly into 4xx responses with QR fallback hints.
 */
export function classifyPairingError(err: unknown): PairingErrorClassification {
  const msg = err instanceof Error ? err.message : String(err || '');

  if (msg.includes('SUPERSEDED_BY_NEW_PAIRING')) {
    return { status: 409, code: 'SUPERSEDED_BY_NEW_PAIRING', fallbackToQr: false };
  }
  if (msg.includes('window.require is not a function')) {
    return { status: 422, code: 'WINDOW_REQUIRE_MISSING', fallbackToQr: true };
  }
  if (msg.includes('window.onCodeReceivedEvent')) {
    return { status: 422, code: 'ON_CODE_RECEIVED_MISSING', fallbackToQr: true };
  }
  if (msg.includes('Execution context was destroyed')) {
    return { status: 409, code: 'EXECUTION_CONTEXT_DESTROYED', fallbackToQr: true };
  }
  if (msg.includes('Invalid E.164')) {
    return { status: 400, code: 'INVALID_PHONE', fallbackToQr: false };
  }
  if (msg.toLowerCase().includes('cooldown') || msg.toLowerCase().includes('rate')) {
    return { status: 429, code: 'PAIRING_COOLDOWN', fallbackToQr: true };
  }

  return { status: 422, code: 'PAIRING_FAILED', fallbackToQr: true };
}
